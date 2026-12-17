import type { FoodItem, DetectedFoodItem, NutritionSource } from '@/lib/types';
import { apiFetch, resolveViaUsda, type UsdaPer100 } from '@/lib/api/client';

export interface ResolvedItem extends DetectedFoodItem {
  resolved_name_en: string;
  resolved_name_fa: string;
  grams: number;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  nutrition_source: NutritionSource;
}

function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/\u200c/g, ' ')
    .replace(/[ي]/g, 'ی')
    .replace(/[ك]/g, 'ک')
    .trim();
}

/**
 * Three-tier nutrition resolution (PDF §3):
 *  1. local_db    — curated Iranian food_items table (job: cultural coverage)
 *  2. usda_fdc    — USDA FoodData Central via the FastAPI backend (server key);
 *                   active only when VITE_API_URL is configured, silently skipped otherwise
 *  3. ai_estimate — vision-model estimate as the last resort
 */
export async function resolveItems(detected: DetectedFoodItem[]): Promise<ResolvedItem[]> {
  const catalog = await fetchCatalog();
  const unmatched = detected.filter((item) => !findMatch(item.name_en, item.name_fa, catalog));
  const usda = unmatched.length > 0
    ? await resolveViaUsda(unmatched.map((i) => i.name_en))
    : new Map<string, UsdaPer100>();

  return detected.map((item) => {
    const match = findMatch(item.name_en, item.name_fa, catalog);
    if (match) {
      return {
        ...item,
        resolved_name_en: match.name_en,
        resolved_name_fa: match.name_fa,
        grams: item.estimated_grams,
        calories: Math.round((match.calories_per_100g * item.estimated_grams) / 100),
        protein_g: Math.round((match.protein_per_100g * item.estimated_grams) / 100),
        carbs_g: Math.round((match.carbs_per_100g * item.estimated_grams) / 100),
        fat_g: Math.round((match.fat_per_100g * item.estimated_grams) / 100),
        nutrition_source: 'local_db' as NutritionSource,
      };
    }
    const usdaFood = usda.get(item.name_en);
    if (usdaFood) {
      rememberPer100(usdaFood.name_en, usdaFood);
      return {
        ...item,
        resolved_name_en: usdaFood.name_en,
        resolved_name_fa: item.name_fa,
        grams: item.estimated_grams,
        calories: Math.round((usdaFood.calories_per_100g * item.estimated_grams) / 100),
        protein_g: Math.round((usdaFood.protein_per_100g * item.estimated_grams) / 100),
        carbs_g: Math.round((usdaFood.carbs_per_100g * item.estimated_grams) / 100),
        fat_g: Math.round((usdaFood.fat_per_100g * item.estimated_grams) / 100),
        nutrition_source: 'usda_fdc' as NutritionSource,
      };
    }
    return {
      ...item,
      resolved_name_en: item.name_en,
      resolved_name_fa: item.name_fa,
      grams: item.estimated_grams,
      calories: item.estimated_calories,
      protein_g: item.estimated_protein_g,
      carbs_g: item.estimated_carbs_g,
      fat_g: item.estimated_fat_g,
      nutrition_source: 'ai_estimate' as NutritionSource,
    };
  });
}

const usdaPer100Cache = new Map<string, UsdaPer100>();

function rememberPer100(nameEn: string, food: UsdaPer100) {
  usdaPer100Cache.set(nameEn, food);
}

export async function recalcForGrams(item: ResolvedItem, grams: number): Promise<ResolvedItem> {
  const usdaFood = item.nutrition_source === 'usda_fdc' ? usdaPer100Cache.get(item.resolved_name_en) : undefined;
  const per100 = usdaFood
    ? { calories: usdaFood.calories_per_100g, protein: usdaFood.protein_per_100g, carbs: usdaFood.carbs_per_100g, fat: usdaFood.fat_per_100g }
    : item.nutrition_source === 'local_db'
      ? await findPer100(item.resolved_name_en)
      : null;
  if (per100) {
    return {
      ...item,
      grams,
      calories: Math.round((per100.calories * grams) / 100),
      protein_g: Math.round((per100.protein * grams) / 100),
      carbs_g: Math.round((per100.carbs * grams) / 100),
      fat_g: Math.round((per100.fat * grams) / 100),
    };
  }
  // AI estimate: scale proportionally from current values
  const factor = item.grams > 0 ? grams / item.grams : 1;
  return {
    ...item,
    grams,
    calories: Math.round(item.calories * factor),
    protein_g: Math.round(item.protein_g * factor),
    carbs_g: Math.round(item.carbs_g * factor),
    fat_g: Math.round(item.fat_g * factor),
  };
}

let per100Cache: Record<string, { calories: number; protein: number; carbs: number; fat: number }> | null = null;

async function findPer100(nameEn: string) {
  if (!per100Cache) {
    const catalog = await fetchCatalog();
    per100Cache = {};
    for (const f of catalog) {
      per100Cache[f.name_en] = {
        calories: f.calories_per_100g,
        protein: f.protein_per_100g,
        carbs: f.carbs_per_100g,
        fat: f.fat_per_100g,
      };
    }
  }
  return per100Cache[nameEn] ?? null;
}

let catalogCache: FoodItem[] | null = null;

/** Local curated catalog from PostgreSQL via the FastAPI backend (cached per session). */
export async function fetchCatalog(): Promise<FoodItem[]> {
  if (catalogCache) return catalogCache;
  catalogCache = await apiFetch<FoodItem[]>('/api/v1/foods?limit=500');
  return catalogCache;
}

function findMatch(nameEn: string, nameFa: string, catalog: FoodItem[]): FoodItem | null {
  const qEn = normalize(nameEn);
  const qFa = normalize(nameFa);
  for (const f of catalog) {
    if (normalize(f.name_en) === qEn || normalize(f.name_fa) === qFa) return f;
  }
  for (const f of catalog) {
    const hay = [f.name_en, f.name_fa, ...(f.aliases ?? [])].map(normalize);
    if (hay.some((h) => (qEn && h.includes(qEn)) || (qFa && h.includes(qFa)))) return f;
  }
  return null;
}

export async function searchCatalog(query: string): Promise<FoodItem[]> {
  const catalog = await fetchCatalog();
  const q = normalize(query);
  if (!q) return catalog.slice(0, 30);
  return catalog
    .filter((f) =>
      [f.name_en, f.name_fa, ...(f.aliases ?? [])].some((n) => normalize(n).includes(q))
    )
    .slice(0, 30);
}
