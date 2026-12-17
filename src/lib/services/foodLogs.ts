import { absoluteUrl, apiFetch } from '@/lib/api/client';
import type { FoodLog, LoggedFoodItem, ImageQualityMeta } from '@/lib/types';

/** Food-log persistence over FastAPI/PostgreSQL. Meal photos are uploaded to
 * POST /food-logs/{id}/image and served under /uploads (backend/uploads dir). */

export async function saveFoodLog(params: {
  userId: string;
  loggedDate: string;
  mealType: FoodLog['meal_type'];
  items: LoggedFoodItem[];
  imageBlob?: Blob | null;
  qualityMeta?: ImageQualityMeta | null;
}): Promise<FoodLog> {
  let log = await apiFetch<FoodLog>('/api/v1/food-logs', {
    method: 'POST',
    body: JSON.stringify({
      logged_date: params.loggedDate,
      meal_type: params.mealType,
      items: params.items,
      opencv_quality_meta: params.qualityMeta ?? null,
    }),
  });

  if (params.imageBlob) {
    const form = new FormData();
    form.append('file', params.imageBlob, 'meal.jpg');
    try {
      log = await apiFetch<FoodLog>(`/api/v1/food-logs/${log.id}/image`, { method: 'POST', body: form });
    } catch {
      /* image is best-effort; the log itself is already saved */
    }
  }
  return log;
}

export async function getFoodLogsForDate(_userId: string, date: string): Promise<FoodLog[]> {
  return apiFetch<FoodLog[]>(`/api/v1/food-logs?date=${encodeURIComponent(date)}`);
}

export async function getFoodLogsRange(_userId: string, sinceDate: string): Promise<FoodLog[]> {
  return apiFetch<FoodLog[]>(`/api/v1/food-logs?from=${encodeURIComponent(sinceDate)}`);
}

export async function deleteFoodLog(_userId: string, logId: string): Promise<void> {
  await apiFetch(`/api/v1/food-logs/${logId}`, { method: 'DELETE' });
}

export async function getDailyImageUrls(logs: FoodLog[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const log of logs) {
    const url = absoluteUrl(log.image_url) ?? (log.image_path ? absoluteUrl(`/uploads/${log.image_path}`) : null);
    if (url) out[log.id] = url;
  }
  return out;
}
