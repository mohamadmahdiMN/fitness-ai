"""USDA FoodData Central client (server-side only — API key never reaches the browser).

Implements the PDF design decision: after a food name is recognised, nutrition
values come from USDA FDC API directly instead of estimating calories from an
image. Nutrient ids (per 100 g): 208 energy (kcal), 203 protein, 204 fat,
205 carbohydrates, 291 fiber.
Docs: https://fdc.nal.usda.gov/api-guide.html
"""
from __future__ import annotations

import httpx

from .config import get_settings
from .schemas import UsdaFood

NUTRIENT_IDS = {208: "calories", 203: "protein", 204: "fat", 205: "carbs", 291: "fiber"}


class UsdaNotConfigured(RuntimeError):
    pass


def parse_fdc_food(raw: dict, fallback_name: str = "") -> UsdaFood | None:
    """Parse one FDC food object into per-100g macros. Returns None without energy."""
    nutrients: dict[int, float] = {}
    for entry in raw.get("foodNutrients", []) or []:
        nid = entry.get("nutrientId") or entry.get("nutrientNumber")
        amount = entry.get("value")
        if nid is None or amount is None:
            continue
        try:
            kind = entry.get("nutrient", {}).get("name", "").lower() if isinstance(entry.get("nutrient"), dict) else ""
            number = int(str(nid)) if str(nid).isdigit() else None
            if number is None and kind:
                number = {"energy": 208, "protein": 203, "total lipid (fat)": 204,
                          "carbohydrate, by difference": 205, "fiber, total dietary": 291}.get(kind)
            if number in NUTRIENT_IDS:
                nutrients[number] = float(amount)
        except (TypeError, ValueError):
            continue
    if 208 not in nutrients:
        return None
    return UsdaFood(
        fdc_id=raw.get("fdcId") or raw.get("fdc_id"),
        name_en=(raw.get("description") or fallback_name or "Unknown food").strip(),
        calories_per_100g=round(nutrients.get(208, 0), 2),
        protein_per_100g=round(nutrients.get(203, 0), 2),
        carbs_per_100g=round(nutrients.get(205, 0), 2),
        fat_per_100g=round(nutrients.get(204, 0), 2),
        fiber_per_100g=round(nutrients.get(291, 0), 2),
    )


async def search_foods(query: str, page_size: int = 5) -> list[UsdaFood]:
    settings = get_settings()
    if not settings.usda_configured:
        raise UsdaNotConfigured("USDA_FDC_API_KEY is not configured on the server")
    url = f"{settings.usda_base_url.rstrip('/')}/foods/search"
    params = {"api_key": settings.usda_api_key, "query": query, "pageSize": min(max(page_size, 1), 25)}
    async with httpx.AsyncClient(timeout=15.0) as client:
        response = await client.get(url, params=params)
        response.raise_for_status()
        payload = response.json()
    foods: list[UsdaFood] = []
    for raw in payload.get("foods", []) or []:
        parsed = parse_fdc_food(raw, fallback_name=query)
        if parsed:
            foods.append(parsed)
    return foods


async def resolve_names(names: list[str]) -> list[tuple[str, UsdaFood | None]]:
    """Best USDA match per detected food name, preserving input order."""
    results: list[tuple[str, UsdaFood | None]] = []
    for name in names:
        try:
            matches = await search_foods(name, page_size=3)
        except Exception:
            matches = []
        results.append((name, matches[0] if matches else None))
    return results
