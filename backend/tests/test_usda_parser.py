"""USDA FDC parsing without any network access."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.usda import parse_fdc_food  # noqa: E402


def _fdc_food():
    return {
        "fdcId": 168879,
        "description": "Rice, white, cooked",
        "foodNutrients": [
            {"nutrientId": 208, "value": 130},
            {"nutrientId": 203, "value": 2.69},
            {"nutrientId": 204, "value": 0.28},
            {"nutrientId": 205, "value": 28.2},
            {"nutrientId": 291, "value": 0.4},
            {"nutrientId": 301, "value": 10},  # calcium: ignored
        ],
    }


def test_parse_per_100g():
    food = parse_fdc_food(_fdc_food())
    assert food is not None
    assert food.name_en == "Rice, white, cooked"
    assert food.calories_per_100g == 130
    assert food.protein_per_100g == 2.69
    assert food.carbs_per_100g == 28.2
    assert food.fat_per_100g == 0.28
    assert food.fiber_per_100g == 0.4
    assert food.source == "usda_fdc"


def test_parse_without_energy_returns_none():
    raw = _fdc_food()
    raw["foodNutrients"] = [n for n in raw["foodNutrients"] if n["nutrientId"] != 208]
    assert parse_fdc_food(raw) is None
