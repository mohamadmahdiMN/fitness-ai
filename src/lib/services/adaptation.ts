import type { FoodLog, ProgressLog, WorkoutCompletion, Profile, NutritionPlan, WorkoutPlan, ProgressAnalytics } from '@/lib/types';
import { withAIFallback } from '@/lib/ai/provider';
import { createNutritionPlanRecord, createWorkoutPlanRecord, updateProfileTargets } from '@/lib/services/plans';
import type { Language } from '@/lib/types';

export function computeAnalytics(
  logs: ProgressLog[],
  foodLogs: FoodLog[],
  completions: WorkoutCompletion[],
  profile: Profile
): ProgressAnalytics {
  const weights = logs.filter((l) => l.weight_kg != null);
  const weightStart = weights.length > 0 ? weights[0].weight_kg! : null;
  const weightLatest = weights.length > 0 ? weights[weights.length - 1].weight_kg! : null;
  const weightDelta = weightStart !== null && weightLatest !== null ? Math.round((weightLatest - weightStart) * 10) / 10 : 0;

  const spanDays = weights.length >= 2
    ? Math.max(1, (new Date(weights[weights.length - 1].logged_date).getTime() - new Date(weights[0].logged_date).getTime()) / (1000 * 60 * 60 * 24 * 7))
    : 0;
  const weeklyRate = spanDays > 0 ? Math.round((weightDelta / spanDays) * 100) / 100 : 0;
  const plateau = weights.length >= 3 && Math.abs(weightDelta) < 0.3;

  const avgCalories = foodLogs.length > 0
    ? Math.round(foodLogs.reduce((a, l) => a + l.total_calories, 0) / Math.max(1, new Set(foodLogs.map((l) => l.logged_date)).size))
    : null;
  const calorieAdherence = avgCalories !== null && profile.target_calories > 0
    ? Math.round((avgCalories / profile.target_calories) * 100)
    : null;
  const avgProtein = foodLogs.length > 0 ? foodLogs.reduce((a, l) => a + l.total_protein_g, 0) / foodLogs.length : null;
  const proteinAdherence = avgProtein !== null && profile.target_protein_g > 0
    ? Math.round((avgProtein / profile.target_protein_g) * 100)
    : null;

  const energies = logs.filter((l) => l.energy_level != null);
  const sleeps = logs.filter((l) => l.sleep_hours != null);

  return {
    weight_start: weightStart,
    weight_latest: weightLatest,
    weight_delta: weightDelta,
    weekly_rate: weeklyRate,
    plateau,
    avg_calories: avgCalories,
    calorie_adherence_pct: calorieAdherence,
    protein_adherence_pct: proteinAdherence,
    workouts_completed: completions.length,
    workouts_planned: Math.round((logs.length / 7) * profile.workout_days_per_week),
    avg_energy: energies.length > 0 ? energies.reduce((a, l) => a + (l.energy_level ?? 0), 0) / energies.length : null,
    avg_sleep: sleeps.length > 0 ? sleeps.reduce((a, l) => a + (l.sleep_hours ?? 0), 0) / sleeps.length : null,
    recent_feedback: logs.filter((l) => l.feedback_text).slice(-3).map((l) => l.feedback_text!),
  };
}

export async function runDynamicAdaptation(params: {
  profile: Profile;
  analytics: ProgressAnalytics;
  currentNutrition: NutritionPlan;
  currentWorkout: WorkoutPlan;
  userFeedback: string;
  language: Language;
}): Promise<{
  nutritionPlan: NutritionPlan;
  workoutPlan: WorkoutPlan;
  result: {
    calorie_adjustment: number;
    observations_en: string; observations_fa: string;
    nutrition_changes_en: string; nutrition_changes_fa: string;
    workout_changes_en: string; workout_changes_fa: string;
    reasoning_en: string; reasoning_fa: string;
  };
}> {
  const { profile, analytics, currentNutrition, currentWorkout, userFeedback, language } = params;
  const enrichedAnalytics: ProgressAnalytics = userFeedback.trim()
    ? { ...analytics, recent_feedback: [...analytics.recent_feedback, userFeedback.trim()].slice(-3) }
    : analytics;
  const { result: decision } = await withAIFallback('adaptation', (ai) =>
    ai.adaptPlans({ profile, language }, enrichedAnalytics)
  );

  const newCalories = Math.max(profile.bmr, profile.target_calories + decision.calorie_adjustment);
  const protein = Math.round(profile.target_protein_g * (analytics.plateau ? 1.05 : 1));
  const fat = Math.round((newCalories * 0.28) / 9);
  const carbs = Math.max(0, Math.round((newCalories - protein * 4 - fat * 9) / 4));

  // Keep the profile targets in sync with the adapted plan so the dashboard,
  // calculator and charts all show the same numbers. (Versioning and
  // deactivation of the previous active plan happen server-side on create.)
  await updateProfileTargets({
    target_calories: newCalories,
    target_protein_g: protein,
    target_carbs_g: carbs,
    target_fat_g: fat,
  });

  const adaptedProfile = {
    ...profile,
    target_calories: newCalories,
    target_protein_g: protein,
    target_carbs_g: carbs,
    target_fat_g: fat,
  };

  // Plans are generated directly against the adapted targets.
  const { result: freshNutrition, provider: nutritionProvider } = await withAIFallback('nutrition-plan', (ai) =>
    ai.generateNutritionPlan({ profile: adaptedProfile, language })
  );
  const { result: freshWorkout, provider: workoutProvider } = await withAIFallback('workout-plan', (ai) =>
    ai.generateWorkoutPlan({ profile: adaptedProfile, language })
  );

  const rescaled = {
    days: freshNutrition.data.days.map((day) => ({
      ...day,
      total_calories: day.meals.reduce((sum, meal) => sum + meal.calories, 0),
    })),
  };

  const adaptationReason = language === 'fa'
    ? decision.reasoning_fa || decision.reasoning_en
    : decision.reasoning_en || decision.reasoning_fa;

  const nPlan = await createNutritionPlanRecord({
    language,
    title: currentNutrition.title,
    daily_target_calories: newCalories,
    daily_protein_g: protein,
    daily_carbs_g: carbs,
    daily_fat_g: fat,
    plan_data: rescaled,
    adaptation_reason: adaptationReason,
    ai_provider_used: nutritionProvider,
  });

  const wPlan = await createWorkoutPlanRecord({
    language,
    title: currentWorkout.title,
    days_per_week: currentWorkout.days_per_week ?? profile.workout_days_per_week,
    goal: currentWorkout.goal ?? profile.fitness_goal,
    location: currentWorkout.location ?? profile.workout_location,
    plan_data: freshWorkout.data,
    adaptation_reason: adaptationReason,
    ai_provider_used: workoutProvider,
  });

  return {
    nutritionPlan: nPlan,
    workoutPlan: wPlan,
    result: decision,
  };
}
