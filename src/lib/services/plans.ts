import { apiFetch, apiFetchOptional } from '@/lib/api/client';
import { withAIFallback } from '@/lib/ai/provider';
import type { Language, Profile, ProfileInput, NutritionPlan, WorkoutPlan, WorkoutCompletion } from '@/lib/types';

/** Profile + plan persistence over the FastAPI/PostgreSQL API.
 * `userId` params are kept for call-site compatibility; ownership is scoped
 * server-side by the JWT subject. */

export async function getProfile(_userId: string): Promise<Profile | null> {
  return apiFetchOptional<Profile>('/api/v1/profiles/me');
}

export async function upsertProfile(_userId: string, input: ProfileInput): Promise<Profile> {
  // Send the raw inputs; the server recomputes metrics authoritatively with
  // the same formulas (backend/app/calculator.py mirrors calculator.ts).
  return apiFetch<Profile>('/api/v1/profiles/me', {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

export async function updateProfileTargets(targets: {
  target_calories: number;
  target_protein_g: number;
  target_carbs_g: number;
  target_fat_g: number;
}): Promise<Profile> {
  return apiFetch<Profile>('/api/v1/profiles/me/targets', {
    method: 'PUT',
    body: JSON.stringify(targets),
  });
}

export interface NutritionPlanRecord {
  title: string;
  language: string;
  daily_target_calories: number;
  daily_protein_g: number;
  daily_carbs_g: number;
  daily_fat_g: number;
  plan_data: NutritionPlan['plan_data'];
  adaptation_reason?: string | null;
  ai_provider_used: string;
}

export interface WorkoutPlanRecord {
  title: string;
  language: string;
  days_per_week: number;
  goal: string;
  location: string;
  plan_data: WorkoutPlan['plan_data'];
  adaptation_reason?: string | null;
  ai_provider_used: string;
}

/** Server assigns version = max+1 and deactivates the previous active plan. */
export async function createNutritionPlanRecord(payload: NutritionPlanRecord): Promise<NutritionPlan> {
  return apiFetch<NutritionPlan>('/api/v1/nutrition-plans', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function createWorkoutPlanRecord(payload: WorkoutPlanRecord): Promise<WorkoutPlan> {
  return apiFetch<WorkoutPlan>('/api/v1/workout-plans', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function generateNutritionPlan(profile: Profile, language: Language): Promise<NutritionPlan> {
  const { result, provider } = await withAIFallback('nutrition-plan', (ai) =>
    ai.generateNutritionPlan({ profile, language })
  );
  return createNutritionPlanRecord({
    title: result.title,
    language,
    daily_target_calories: profile.target_calories,
    daily_protein_g: profile.target_protein_g,
    daily_carbs_g: profile.target_carbs_g,
    daily_fat_g: profile.target_fat_g,
    plan_data: result.data,
    ai_provider_used: provider,
  });
}

export async function generateWorkoutPlan(profile: Profile, language: Language): Promise<WorkoutPlan> {
  const { result, provider } = await withAIFallback('workout-plan', (ai) =>
    ai.generateWorkoutPlan({ profile, language })
  );
  return createWorkoutPlanRecord({
    title: result.title,
    language,
    days_per_week: profile.workout_days_per_week,
    goal: profile.fitness_goal,
    location: profile.workout_location,
    plan_data: result.data,
    ai_provider_used: provider,
  });
}

export async function getActiveNutritionPlan(_userId: string): Promise<NutritionPlan | null> {
  return apiFetchOptional<NutritionPlan>('/api/v1/nutrition-plans/active');
}

export async function getNutritionHistory(_userId: string): Promise<NutritionPlan[]> {
  return apiFetch<NutritionPlan[]>('/api/v1/nutrition-plans');
}

export async function getActiveWorkoutPlan(_userId: string): Promise<WorkoutPlan | null> {
  return apiFetchOptional<WorkoutPlan>('/api/v1/workout-plans/active');
}

export async function getWorkoutHistory(_userId: string): Promise<WorkoutPlan[]> {
  return apiFetch<WorkoutPlan[]>('/api/v1/workout-plans');
}

export async function saveWorkoutCompletion(
  _userId: string,
  completion: Omit<WorkoutCompletion, 'id'>
): Promise<WorkoutCompletion> {
  return apiFetch<WorkoutCompletion>('/api/v1/workout-completions', {
    method: 'POST',
    body: JSON.stringify(completion),
  });
}

export async function getWorkoutCompletions(_userId: string, days = 30): Promise<WorkoutCompletion[]> {
  return apiFetch<WorkoutCompletion[]>(`/api/v1/workout-completions?days=${days}`);
}
