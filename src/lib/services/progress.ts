import { apiFetch } from '@/lib/api/client';
import type { ProgressLog, Mood } from '@/lib/types';

export interface CheckInInput {
  logged_date: string;
  weight_kg?: number | null;
  body_fat_pct?: number | null;
  waist_cm?: number | null;
  water_ml?: number | null;
  sleep_hours?: number | null;
  energy_level?: number | null;
  adherence_score?: number | null;
  mood?: Mood | null;
  feedback_text?: string | null;
}

/** Upsert by (user, logged_date); server merges only provided fields,
 * so e.g. adding water never wipes the day's weight. */
export async function upsertProgressLog(_userId: string, input: CheckInInput): Promise<ProgressLog> {
  return apiFetch<ProgressLog>('/api/v1/progress-logs', {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

export async function getProgressLogs(_userId: string, days = 30): Promise<ProgressLog[]> {
  return apiFetch<ProgressLog[]>(`/api/v1/progress-logs?days=${days}`);
}
