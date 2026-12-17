import type {
  Language,
  Profile,
  VisionAnalysis,
  NutritionPlanData,
  WorkoutPlanData,
  ProgressAnalytics,
} from '@/lib/types';

export interface PlanContext {
  profile: Profile;
  language: Language;
}

export interface CoachContext {
  name: string;
  language: Language;
  remainingCalories: number | null;
  goalLabel: string;
  goalLabelFa: string;
  todayCalories: number | null;
  profile?: Profile | null;
}

export interface AdaptationDecision {
  calorie_adjustment: number;
  observations_en: string;
  observations_fa: string;
  nutrition_changes_en: string;
  nutrition_changes_fa: string;
  workout_changes_en: string;
  workout_changes_fa: string;
  reasoning_en: string;
  reasoning_fa: string;
}

export interface GeneratedNutritionPlan {
  title: string;
  dailyTargetCalories: number;
  data: NutritionPlanData;
}

export interface GeneratedWorkoutPlan {
  title: string;
  data: WorkoutPlanData;
}

export interface AIProvider {
  /** Identifier persisted alongside generated plans (`mock`, `gemini`, ...). */
  readonly name: string;
  analyzeFoodImage(imageBytes: Uint8Array, userHint: string | null, language: Language): Promise<VisionAnalysis>;
  generateNutritionPlan(ctx: PlanContext): Promise<GeneratedNutritionPlan>;
  generateWorkoutPlan(ctx: PlanContext): Promise<GeneratedWorkoutPlan>;
  adaptPlans(ctx: PlanContext, analytics: ProgressAnalytics): Promise<AdaptationDecision>;
  streamCoachChat(messages: { role: string; content: string }[], userContext: CoachContext): AsyncGenerator<string>;
}
