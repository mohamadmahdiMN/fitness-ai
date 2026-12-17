export type Language = 'en' | 'fa';

export type Gender = 'male' | 'female' | 'other';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
export type FitnessGoal = 'weight_loss' | 'muscle_gain' | 'maintenance' | 'recomposition' | 'endurance';
export type DietaryPreference = 'standard' | 'vegetarian' | 'vegan' | 'keto' | 'mediterranean' | 'high_protein' | 'halal_iranian';
export type WorkoutLocation = 'gym' | 'home' | 'minimal_equipment';
export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export type Mood = 'great' | 'good' | 'neutral' | 'tired' | 'stressed';
export type NutritionSource = 'local_db' | 'usda_fdc' | 'ai_estimate';

export interface ProfileInput {
  age: number;
  gender: Gender;
  height_cm: number;
  current_weight_kg: number;
  target_weight_kg: number;
  activity_level: ActivityLevel;
  fitness_goal: FitnessGoal;
  dietary_preference: DietaryPreference;
  allergies: string[];
  medical_conditions: string[];
  workout_location: WorkoutLocation;
  workout_days_per_week: number;
}

export interface ComputedMetrics {
  bmi: number;
  bmr: number;
  tdee: number;
  target_calories: number;
  target_protein_g: number;
  target_carbs_g: number;
  target_fat_g: number;
  target_water_ml: number;
}

export interface Profile extends ComputedMetrics {
  user_id: string;
  age: number;
  gender: Gender;
  height_cm: number;
  current_weight_kg: number;
  target_weight_kg: number;
  activity_level: ActivityLevel;
  fitness_goal: FitnessGoal;
  dietary_preference: DietaryPreference;
  allergies: string[];
  medical_conditions: string[];
  workout_location: WorkoutLocation;
  workout_days_per_week: number;
  onboarding_completed: boolean;
}

export interface FoodItem {
  id: string;
  name_en: string;
  name_fa: string;
  aliases: string[];
  category: string;
  calories_per_100g: number;
  protein_per_100g: number;
  carbs_per_100g: number;
  fat_per_100g: number;
  fiber_per_100g: number;
  default_serving_name_en: string | null;
  default_serving_name_fa: string | null;
  default_serving_grams: number | null;
  source: string;
  /** USDA FoodData Central id when macros were verified against FDC (migration 20261212160000). */
  usda_fdc_id?: number | null;
  /** Dataset provenance for recognizer classes: food101 | cafsd | jfb | web_scrape | curated. */
  source_dataset?: string | null;
}

export interface LoggedFoodItem {
  name_en: string;
  name_fa: string;
  grams: number;
  serving_label: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  confidence: number;
  nutrition_source: NutritionSource;
}

export interface FoodLog {
  id: string;
  user_id: string;
  logged_date: string;
  meal_type: MealType;
  image_path: string | null;
  /** Server-relative URL (`/uploads/...`) when a photo was uploaded. */
  image_url?: string | null;
  opencv_quality_meta: ImageQualityMeta | null;
  items: LoggedFoodItem[];
  total_calories: number;
  total_protein_g: number;
  total_carbs_g: number;
  total_fat_g: number;
  notes: string | null;
  created_at: string;
}

export interface DetectedFoodItem {
  name_en: string;
  name_fa: string;
  estimated_grams: number;
  serving_description_en: string;
  serving_description_fa: string;
  confidence: number;
  estimated_calories: number;
  estimated_protein_g: number;
  estimated_carbs_g: number;
  estimated_fat_g: number;
}

export interface ImageQualityMeta {
  width: number;
  height: number;
  aspect_ratio: number;
  sharpness: number;
  is_blurry: boolean;
  brightness: number;
  lighting_status: 'too_dark' | 'optimal' | 'overexposed';
  color_richness: number;
  quality_score: number;
  enhanced: boolean;
  tips_en: string[];
  tips_fa: string[];
}

export interface VisionAnalysis {
  dish_summary_en: string;
  dish_summary_fa: string;
  items: DetectedFoodItem[];
  health_tip_en: string;
  health_tip_fa: string;
  meal_balance_score: number;
}

export interface NutritionPlanDay {
  day: string;
  day_fa: string;
  meals: {
    meal_type: MealType;
    name_en: string;
    name_fa: string;
    ingredients_en: string;
    ingredients_fa: string;
    prep_tip_en: string;
    prep_tip_fa: string;
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
  }[];
  total_calories: number;
}

export interface NutritionPlanData {
  days: NutritionPlanDay[];
}

export interface NutritionPlan {
  id: string;
  version: number;
  is_active: boolean;
  language: string;
  title: string;
  daily_target_calories: number;
  daily_protein_g: number;
  daily_carbs_g: number;
  daily_fat_g: number;
  plan_data: NutritionPlanData;
  adaptation_reason: string | null;
  ai_provider_used: string;
  created_at: string;
}

export interface WorkoutExercise {
  name_en: string;
  name_fa: string;
  muscle: string;
  muscle_fa: string;
  sets: number;
  reps: string;
  rest_seconds: number;
  tip_en: string;
  tip_fa: string;
}

export interface WorkoutDay {
  day: string;
  day_fa: string;
  day_index: number;
  is_rest: boolean;
  focus_en: string;
  focus_fa: string;
  exercises: WorkoutExercise[];
}

export interface WorkoutPlanData {
  days: WorkoutDay[];
}

export interface WorkoutPlan {
  id: string;
  version: number;
  is_active: boolean;
  language: string;
  title: string;
  days_per_week: number;
  goal: string;
  location: string;
  plan_data: WorkoutPlanData;
  adaptation_reason: string | null;
  ai_provider_used: string;
  created_at: string;
}

export interface WorkoutCompletion {
  id: string;
  workout_plan_id: string | null;
  completed_date: string;
  day_index: number;
  duration_minutes: number;
  perceived_difficulty: number;
  completed_exercises: string[];
  notes: string | null;
}

export interface ProgressLog {
  id: string;
  logged_date: string;
  weight_kg: number | null;
  body_fat_pct: number | null;
  waist_cm: number | null;
  water_ml: number | null;
  sleep_hours: number | null;
  energy_level: number | null;
  adherence_score: number | null;
  mood: Mood | null;
  feedback_text: string | null;
}

export interface ChatSession {
  id: string;
  title: string;
  language: string;
  created_at: string;
}

export interface ChatMessage {
  id: string;
  session_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  created_at: string;
}

export interface ProgressAnalytics {
  weight_start: number | null;
  weight_latest: number | null;
  weight_delta: number;
  weekly_rate: number;
  plateau: boolean;
  avg_calories: number | null;
  calorie_adherence_pct: number | null;
  protein_adherence_pct: number | null;
  workouts_completed: number;
  workouts_planned: number;
  avg_energy: number | null;
  avg_sleep: number | null;
  recent_feedback: string[];
}

export interface AdaptationResult {
  previous_targets: { calories: number; protein_g: number; carbs_g: number; fat_g: number };
  new_targets: { calories: number; protein_g: number; carbs_g: number; fat_g: number };
  observations: string;
  observations_fa: string;
  nutrition_changes: string;
  nutrition_changes_fa: string;
  workout_changes: string;
  workout_changes_fa: string;
  reasoning: string;
  reasoning_fa: string;
  nutrition_plan: NutritionPlan;
  workout_plan: WorkoutPlan;
}
