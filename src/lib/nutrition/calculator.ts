import type { ActivityLevel, ComputedMetrics, FitnessGoal, Gender, ProfileInput } from '@/lib/types';

export function calcBMI(weightKg: number, heightCm: number): number {
  const m = heightCm / 100;
  return round(weightKg / (m * m), 1);
}

export function bmiCategory(bmi: number, lang: 'en' | 'fa'): string {
  let key: string;
  if (bmi < 18.5) key = 'underweight';
  else if (bmi < 25) key = 'normal';
  else if (bmi < 30) key = 'overweight';
  else key = 'obese';
  const labels: Record<string, Record<string, string>> = {
    en: { underweight: 'Underweight', normal: 'Normal', overweight: 'Overweight', obese: 'Obese' },
    fa: { underweight: 'کم‌وزن', normal: 'نرمال', overweight: 'اضافه‌وزن', obese: 'چاقی' },
  };
  return labels[lang][key];
}

export function calcBMR(weightKg: number, heightCm: number, age: number, gender: Gender): number {
  const base = 10 * weightKg + 6.25 * heightCm - 5 * age;
  if (gender === 'male') return Math.round(base + 5);
  if (gender === 'female') return Math.round(base - 161);
  return Math.round(base - 78);
}

const TDEE_MULTIPLIERS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

export function calcTDEE(bmr: number, activity: ActivityLevel): number {
  return Math.round(bmr * TDEE_MULTIPLIERS[activity]);
}

export function calcTargetCalories(tdee: number, bmr: number, goal: FitnessGoal): number {
  switch (goal) {
    case 'weight_loss':
      return Math.max(Math.round(bmr * 1.05), Math.round(tdee - 500));
    case 'muscle_gain':
      return Math.round(tdee + 300);
    case 'recomposition':
      return Math.round(tdee - 150);
    case 'endurance':
      return Math.round(tdee + 200);
    case 'maintenance':
    default:
      return Math.round(tdee);
  }
}

export function calcMacros(
  targetCalories: number,
  weightKg: number,
  goal: FitnessGoal,
  dietaryPreference: string
): { protein: number; carbs: number; fat: number } {
  let proteinPerKg: number;
  let fatPct: number;
  let carbPct: number;

  if (dietaryPreference === 'keto') {
    proteinPerKg = 1.6;
    fatPct = 0.7;
    carbPct = 0.05;
  } else if (goal === 'muscle_gain' || goal === 'recomposition') {
    proteinPerKg = 2.0;
    fatPct = 0.25;
    carbPct = 0.45;
  } else {
    proteinPerKg = 1.6;
    fatPct = 0.28;
    carbPct = 0.42;
  }

  const protein = Math.round(proteinPerKg * weightKg);
  const fat = Math.round((targetCalories * fatPct) / 9);
  let carbs = Math.round((targetCalories * carbPct) / 4);

  // reconcile so totals approximate target calories
  const remainder = targetCalories - (protein * 4 + fat * 9 + carbs * 4);
  if (dietaryPreference !== 'keto') carbs = Math.max(0, carbs + Math.round(remainder / 4));

  return { protein, carbs, fat };
}

export function calcWaterMl(weightKg: number, activity: ActivityLevel): number {
  const base = weightKg * 33;
  const bonus: Record<ActivityLevel, number> = {
    sedentary: 0,
    light: 150,
    moderate: 300,
    active: 500,
    very_active: 700,
  };
  return Math.round((base + bonus[activity]) / 50) * 50;
}

export function weeksToGoal(currentKg: number, targetKg: number): number {
  const delta = Math.abs(currentKg - targetKg);
  if (delta < 0.1) return 0;
  const rate = currentKg > targetKg ? 0.5 : 0.25;
  return Math.ceil(delta / rate);
}

export function computeAllMetrics(input: ProfileInput): ComputedMetrics {
  const bmi = calcBMI(input.current_weight_kg, input.height_cm);
  const bmr = calcBMR(input.current_weight_kg, input.height_cm, input.age, input.gender);
  const tdee = calcTDEE(bmr, input.activity_level);
  const targetCalories = calcTargetCalories(tdee, bmr, input.fitness_goal);
  const macros = calcMacros(targetCalories, input.current_weight_kg, input.fitness_goal, input.dietary_preference);
  const water = calcWaterMl(input.current_weight_kg, input.activity_level);
  return {
    bmi,
    bmr,
    tdee,
    target_calories: targetCalories,
    target_protein_g: macros.protein,
    target_carbs_g: macros.carbs,
    target_fat_g: macros.fat,
    target_water_ml: water,
  };
}

export function round(v: number, digits = 0): number {
  const f = Math.pow(10, digits);
  return Math.round(v * f) / f;
}
