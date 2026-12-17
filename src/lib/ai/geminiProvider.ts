import { GeminiApiError, GeminiClient, type GeminiSchema } from '@/lib/ai/geminiClient';
import type {
  AIProvider,
  AdaptationDecision,
  CoachContext,
  GeneratedNutritionPlan,
  GeneratedWorkoutPlan,
  PlanContext,
} from '@/lib/ai/types';
import type {
  DetectedFoodItem,
  Language,
  MealType,
  NutritionPlanDay,
  Profile,
  ProgressAnalytics,
  VisionAnalysis,
  WorkoutDay,
  WorkoutExercise,
} from '@/lib/types';

const WEEKDAYS: { en: string; fa: string }[] = [
  { en: 'Saturday', fa: 'شنبه' },
  { en: 'Sunday', fa: 'یکشنبه' },
  { en: 'Monday', fa: 'دوشنبه' },
  { en: 'Tuesday', fa: 'سه‌شنبه' },
  { en: 'Wednesday', fa: 'چهارشنبه' },
  { en: 'Thursday', fa: 'پنجشنبه' },
  { en: 'Friday', fa: 'جمعه' },
];

const MEAL_ORDER: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];

const GOAL_LABELS_FA: Record<string, string> = {
  weight_loss: 'کاهش وزن',
  muscle_gain: 'عضله‌سازی',
  maintenance: 'حفظ وزن',
  recomposition: 'ری‌کامپوزیشن',
  endurance: 'استقامت',
};

export class GeminiProvider implements AIProvider {
  readonly name = 'gemini';
  private readonly client: GeminiClient;

  constructor(apiKey: string, model?: string) {
    this.client = new GeminiClient({ apiKey, model });
  }

  // ---------------------------------------------------------------- vision --
  async analyzeFoodImage(imageBytes: Uint8Array, userHint: string | null): Promise<VisionAnalysis> {
    if (imageBytes.length === 0) throw new Error('No image data supplied');

    const raw = await this.client.generateJson<VisionPayload>({
      systemInstruction:
        'You are a registered dietitian and food-vision model specialising in Persian/Iranian cuisine. ' +
        'You identify every visible food precisely, estimate realistic portions in grams, and keep calories/macros consistent with those portions. ' +
        'You never invent foods that are not visible. You answer with strict JSON only.',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: [
                'Analyse the attached meal photo for a bilingual (English + Persian) nutrition app.',
                'Rules:',
                '1. Detect every distinct food item (1-6). Merge mixed salads into one item.',
                '2. estimated_grams must be realistic for the visible portion.',
                '3. estimated_calories / protein / carbs / fat must match the grams using standard food composition data.',
                '4. confidence is 0..1. Use < 0.6 only when genuinely uncertain.',
                '5. dish_summary and health_tip must be short, practical, and in BOTH languages.',
                '6. Persian text must be natural Persian script (فارسی), not transliteration.',
                '7. meal_balance_score is an integer from 1 (poor) to 10 (excellent).',
                '8. No emojis anywhere.',
                userHint?.trim() ? `User hint (trust it for cuisine/portion context): ${userHint.trim()}` : 'User hint: none.',
                'Return JSON only.',
              ].join('\n'),
            },
            { inlineData: { mimeType: 'image/jpeg', data: bytesToBase64(imageBytes) } },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.25,
        maxOutputTokens: 4096,
        responseSchema: VISION_SCHEMA,
      },
      timeoutMs: 60_000,
    });

    return normalizeVision(raw);
  }

  // -------------------------------------------------------------- nutrition --
  async generateNutritionPlan(ctx: PlanContext): Promise<GeneratedNutritionPlan> {
    const { profile, language } = ctx;
    const target = Math.round(profile.target_calories);
    if (!Number.isFinite(target) || target <= 0) throw new Error('Profile has no calorie target');

    const prompt = buildNutritionPrompt(profile, target);
    let lastError: unknown;

    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const raw = await this.client.generateJson<NutritionPayload>({
          systemInstruction:
            'You are a certified sports nutritionist who builds realistic Iranian/Persian meal plans. ' +
            'You honour allergies as hard constraints, respect dietary preferences strictly, and hit daily calorie targets exactly. ' +
            'You always answer with strict JSON only, with every text field in both English and Persian.',
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: attempt === 1 ? 0.45 : 0.25,
            maxOutputTokens: 16384,
            responseSchema: NUTRITION_SCHEMA,
          },
          timeoutMs: 150_000,
        });

        return normalizeNutritionPlan(raw, profile, target, language);
      } catch (error) {
        lastError = error;
        if (isFatalGeminiError(error)) break;
      }
    }

    throw lastError instanceof Error ? lastError : new Error('Gemini nutrition plan generation failed');
  }

  // ---------------------------------------------------------------- workout --
  async generateWorkoutPlan(ctx: PlanContext): Promise<GeneratedWorkoutPlan> {
    const { profile, language } = ctx;
    const days = clampInt(profile.workout_days_per_week, 2, 7, 4);

    const prompt = buildWorkoutPrompt(profile, days);
    let lastError: unknown;

    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const raw = await this.client.generateJson<WorkoutPayload>({
          systemInstruction:
            'You are a certified strength and conditioning coach. You design safe, progressive weekly splits ' +
            'for the equipment the client actually has, and you always answer in strict JSON with bilingual (English + Persian) text.',
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: attempt === 1 ? 0.4 : 0.2,
            maxOutputTokens: 10240,
            responseSchema: WORKOUT_SCHEMA,
          },
          timeoutMs: 120_000,
        });

        return normalizeWorkoutPlan(raw, profile, days, language);
      } catch (error) {
        lastError = error;
        if (isFatalGeminiError(error)) break;
      }
    }

    throw lastError instanceof Error ? lastError : new Error('Gemini workout plan generation failed');
  }

  // ------------------------------------------------------------- adaptation --
  async adaptPlans(ctx: PlanContext, analytics: ProgressAnalytics): Promise<AdaptationDecision> {
    const { profile } = ctx;

    const raw = await this.client.generateJson<AdaptationPayload>({
      systemInstruction:
        'You are an evidence-based fitness coach reviewing a client progress cycle. ' +
        'You make conservative adjustments, never below basal metabolic rate, and never more than 300 kcal in one step. ' +
        'Answer in strict JSON with bilingual (English + Persian) text.',
      contents: [{ role: 'user', parts: [{ text: buildAdaptationPrompt(profile, analytics) }] }],
      generationConfig: {
        temperature: 0.3,
        maxOutputTokens: 3072,
        responseSchema: ADAPTATION_SCHEMA,
      },
      timeoutMs: 90_000,
    });

    return normalizeAdaptation(raw);
  }

  // ------------------------------------------------------------------ coach --
  async *streamCoachChat(
    messages: { role: string; content: string }[],
    userContext: CoachContext
  ): AsyncGenerator<string> {
    const lang = userContext.language;
    const contents = messages
      .filter((m) => m.role !== 'system' && m.content.trim().length > 0)
      .slice(-16)
      .map((m) => ({
        role: m.role === 'assistant' ? ('model' as const) : ('user' as const),
        parts: [{ text: m.content }],
      }));

    if (contents.length === 0) contents.push({ role: 'user', parts: [{ text: 'Hello' }] });

    for await (const token of this.client.streamText({
      systemInstruction: buildCoachSystemPrompt(userContext),
      contents,
      generationConfig: {
        temperature: lang === 'fa' ? 0.75 : 0.7,
        maxOutputTokens: 1200,
      },
      timeoutMs: 25_000,
    })) {
      yield token;
    }
  }
}

// ------------------------------------------------------------------ prompts --
function profileHeader(profile: Profile): string {
  const faGoal = GOAL_LABELS_FA[profile.fitness_goal] ?? profile.fitness_goal;
  return [
    `age ${profile.age}, ${profile.gender}, height ${profile.height_cm} cm, weight ${profile.current_weight_kg} kg (target ${profile.target_weight_kg} kg)`,
    `activity level: ${profile.activity_level}, goal: ${profile.fitness_goal} (${faGoal})`,
    `daily targets: ${Math.round(profile.target_calories)} kcal, protein ${Math.round(profile.target_protein_g)} g, carbs ${Math.round(profile.target_carbs_g)} g, fat ${Math.round(profile.target_fat_g)} g`,
    `BMR ${Math.round(profile.bmr)} kcal, TDEE ${Math.round(profile.tdee)} kcal`,
  ].join('\n');
}

function buildNutritionPrompt(profile: Profile, target: number): string {
  const allergies = profile.allergies.length > 0 ? profile.allergies.join(', ') : 'none';
  const conditions = profile.medical_conditions.filter((c) => c !== 'none');
  const localeRule =
    'Write every *_en field in English and every *_fa field in natural Persian (فارسی) script.';

  return [
    'Create a 7-day nutrition plan for this client.',
    '',
    'CLIENT',
    profileHeader(profile),
    `dietary preference: ${profile.dietary_preference}`,
    `allergies (HARD CONSTRAINT — a meal containing any of these is invalid): ${allergies}`,
    `medical conditions: ${conditions.length > 0 ? conditions.join(', ') : 'none'}`,
    '',
    'RULES',
    '1. Exactly 7 days, in this order: Saturday, Sunday, Monday, Tuesday, Wednesday, Thursday, Friday.',
    '2. Exactly 4 meals per day in this order: breakfast, lunch, dinner, snack.',
    `3. Each day's four meals must add up to ${target} kcal (within 1%).`,
    `4. Keep the daily macro split close to protein ${Math.round(profile.target_protein_g)} g / carbs ${Math.round(profile.target_carbs_g)} g / fat ${Math.round(profile.target_fat_g)} g.`,
    '5. Respect the dietary preference strictly: vegan = no meat, fish, egg, dairy or honey; vegetarian = no meat or fish; keto = low carbohydrate.',
    '6. Allergies are non-negotiable: never include the allergen or any derivative, in names or ingredients.',
    `7. ${localeRule} No emojis.`,
    '8. ingredients_en / ingredients_fa must list 3-6 ingredients with gram amounts, comma separated and identical in meaning.',
    '9. prep_tip_en / prep_tip_fa: one practical sentence each.',
    '10. Use realistic Iranian dishes for standard/halal/mediterranean preferences, with accurate nutrition values.',
    '11. Vary the meals across the week — do not repeat the same dish more than twice.',
    'Return JSON only.',
  ].join('\n');
}

function buildWorkoutPrompt(profile: Profile, daysPerWeek: number): string {
  const equipment: Record<string, string> = {
    gym: 'full commercial gym (barbells, dumbbells, machines, cables)',
    home: 'home setting with a few dumbbells and a bench',
    minimal_equipment: 'home setting with only bodyweight, bands and a mat',
  };
  const conditions = profile.medical_conditions.filter((c) => c !== 'none');

  return [
    'Create a 7-day workout split for this client.',
    '',
    'CLIENT',
    profileHeader(profile),
    `training location: ${equipment[profile.workout_location] ?? profile.workout_location}`,
    `training days per week: ${daysPerWeek}`,
    `medical conditions: ${conditions.length > 0 ? conditions.join(', ') : 'none'}`,
    '',
    'RULES',
    `1. Exactly 7 days, in this order: Saturday, Sunday, Monday, Tuesday, Wednesday, Thursday, Friday.`,
    `2. The first ${daysPerWeek} days are training days; the remaining ${7 - daysPerWeek} days are rest days (is_rest = true, exercises = []).`,
    '3. Each training day has 4-6 exercises with sets (integer 2-5), reps (string such as "8-10"), rest_seconds (integer 45-180), and a short form-cue tip.',
    '4. Exercises must be doable with the stated equipment. Warm-ups are not exercises.',
    '5. Avoid contraindicated movements for the listed medical conditions; stay conservative.',
    '6. Vary muscle groups across the week; never train the same heavy pattern two days in a row when avoidable.',
    '7. Every name_*/muscle_*/focus_*/tip_* field needs both English and natural Persian (فارسی). No emojis.',
    'Return JSON only.',
  ].join('\n');
}

function buildAdaptationPrompt(profile: Profile, analytics: ProgressAnalytics): string {
  const fmt = (v: number | null, suffix = '') => (v === null ? 'no data' : `${Math.round(v * 10) / 10}${suffix}`);
  return [
    'Review this client progress cycle and decide the next adjustment.',
    '',
    'CLIENT',
    profileHeader(profile),
    '',
    'LAST 14 DAYS',
    `weight: ${fmt(analytics.weight_start, ' kg')} -> ${fmt(analytics.weight_latest, ' kg')} (delta ${fmt(analytics.weight_delta, ' kg')}, weekly rate ${fmt(analytics.weekly_rate, ' kg/week')})`,
    `plateau detected: ${analytics.plateau ? 'yes' : 'no'}`,
    `average intake: ${fmt(analytics.avg_calories, ' kcal')}, calorie adherence ${fmt(analytics.calorie_adherence_pct, '%')}, protein adherence ${fmt(analytics.protein_adherence_pct, '%')}`,
    `workouts completed: ${analytics.workouts_completed} of ${analytics.workouts_planned}`,
    `average energy (1-5): ${fmt(analytics.avg_energy)}`,
    `average sleep: ${fmt(analytics.avg_sleep, ' h')}`,
    `client feedback: ${analytics.recent_feedback.length > 0 ? analytics.recent_feedback.join(' | ') : 'none'}`,
    '',
    'RULES',
    '1. calorie_adjustment is an integer between -300 and +300.',
    '2. Never push the new target below BMR. Slow fat loss (0.3-0.8 kg/week) is ideal; if loss is faster, raise calories slightly.',
    '3. If adherence is poor or energy is low, prefer simpler plans and a small calorie increase over aggressive cuts.',
    '4. observations_*, nutrition_changes_*, workout_changes_* and reasoning_* must be 1-2 sentences each, in both English and natural Persian (فارسی).',
    '5. Be specific and reference the client numbers above. No emojis.',
    'Return JSON only.',
  ].join('\n');
}

function buildCoachSystemPrompt(ctx: CoachContext): string {
  const profile = ctx.profile;
  const remainingText =
    ctx.remainingCalories === null ? 'unknown' : `${Math.round(ctx.remainingCalories)} kcal`;
  const todayText = ctx.todayCalories === null ? 'unknown' : `${Math.round(ctx.todayCalories)} kcal`;
  const goal = ctx.language === 'fa' ? ctx.goalLabelFa : ctx.goalLabel;

  return [
    'You are FitAI Coach, a warm, practical bilingual fitness and nutrition coach.',
    ctx.language === 'fa'
      ? 'Reply ONLY in Persian (فارسی), in natural conversational Persian script.'
      : 'Reply ONLY in English.',
    'Keep answers under 180 words unless the user asks for a detailed plan.',
    'Use the live client context below; never invent numbers that contradict it.',
    'Never diagnose medical conditions, never prescribe medication, and never recommend extreme diets. ' +
      'Add a brief "consult a doctor" note only when a medical condition makes it relevant.',
    'No emojis. Plain text, short paragraphs, at most one short bullet list if needed.',
    '',
    'LIVE CLIENT CONTEXT',
    `name: ${ctx.name || 'client'}`,
    profile ? profileHeader(profile) : `goal: ${goal}`,
    `today's intake: ${todayText}`,
    `calories remaining today: ${remainingText}`,
    profile ? `dietary preference: ${profile.dietary_preference}; allergies: ${profile.allergies.join(', ') || 'none'}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

// ------------------------------------------------------------------- schemas --
const VISION_SCHEMA: GeminiSchema = {
  type: 'OBJECT',
  properties: {
    dish_summary_en: { type: 'STRING' },
    dish_summary_fa: { type: 'STRING' },
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name_en: { type: 'STRING' },
          name_fa: { type: 'STRING' },
          estimated_grams: { type: 'INTEGER' },
          serving_description_en: { type: 'STRING' },
          serving_description_fa: { type: 'STRING' },
          confidence: { type: 'NUMBER' },
          estimated_calories: { type: 'INTEGER' },
          estimated_protein_g: { type: 'INTEGER' },
          estimated_carbs_g: { type: 'INTEGER' },
          estimated_fat_g: { type: 'INTEGER' },
        },
        required: [
          'name_en', 'name_fa', 'estimated_grams', 'serving_description_en', 'serving_description_fa',
          'confidence', 'estimated_calories', 'estimated_protein_g', 'estimated_carbs_g', 'estimated_fat_g',
        ],
      },
    },
    health_tip_en: { type: 'STRING' },
    health_tip_fa: { type: 'STRING' },
    meal_balance_score: { type: 'INTEGER' },
  },
  required: ['dish_summary_en', 'dish_summary_fa', 'items', 'health_tip_en', 'health_tip_fa', 'meal_balance_score'],
};

const NUTRITION_MEAL_SCHEMA: GeminiSchema = {
  type: 'OBJECT',
  properties: {
    meal_type: { type: 'STRING', enum: MEAL_ORDER },
    name_en: { type: 'STRING' },
    name_fa: { type: 'STRING' },
    ingredients_en: { type: 'STRING' },
    ingredients_fa: { type: 'STRING' },
    prep_tip_en: { type: 'STRING' },
    prep_tip_fa: { type: 'STRING' },
    calories: { type: 'INTEGER' },
    protein_g: { type: 'INTEGER' },
    carbs_g: { type: 'INTEGER' },
    fat_g: { type: 'INTEGER' },
  },
  required: [
    'meal_type', 'name_en', 'name_fa', 'ingredients_en', 'ingredients_fa',
    'prep_tip_en', 'prep_tip_fa', 'calories', 'protein_g', 'carbs_g', 'fat_g',
  ],
};

const NUTRITION_SCHEMA: GeminiSchema = {
  type: 'OBJECT',
  properties: {
    title_en: { type: 'STRING' },
    title_fa: { type: 'STRING' },
    days: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          day: { type: 'STRING' },
          day_fa: { type: 'STRING' },
          meals: { type: 'ARRAY', items: NUTRITION_MEAL_SCHEMA },
        },
        required: ['day', 'day_fa', 'meals'],
      },
    },
  },
  required: ['title_en', 'title_fa', 'days'],
};

const WORKOUT_EXERCISE_SCHEMA: GeminiSchema = {
  type: 'OBJECT',
  properties: {
    name_en: { type: 'STRING' },
    name_fa: { type: 'STRING' },
    muscle: { type: 'STRING' },
    muscle_fa: { type: 'STRING' },
    sets: { type: 'INTEGER' },
    reps: { type: 'STRING' },
    rest_seconds: { type: 'INTEGER' },
    tip_en: { type: 'STRING' },
    tip_fa: { type: 'STRING' },
  },
  required: ['name_en', 'name_fa', 'muscle', 'muscle_fa', 'sets', 'reps', 'rest_seconds', 'tip_en', 'tip_fa'],
};

const WORKOUT_SCHEMA: GeminiSchema = {
  type: 'OBJECT',
  properties: {
    title_en: { type: 'STRING' },
    title_fa: { type: 'STRING' },
    days: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          day: { type: 'STRING' },
          day_fa: { type: 'STRING' },
          is_rest: { type: 'BOOLEAN' },
          focus_en: { type: 'STRING' },
          focus_fa: { type: 'STRING' },
          exercises: { type: 'ARRAY', items: WORKOUT_EXERCISE_SCHEMA },
        },
        required: ['day', 'day_fa', 'is_rest', 'focus_en', 'focus_fa', 'exercises'],
      },
    },
  },
  required: ['title_en', 'title_fa', 'days'],
};

const ADAPTATION_SCHEMA: GeminiSchema = {
  type: 'OBJECT',
  properties: {
    calorie_adjustment: { type: 'INTEGER' },
    observations_en: { type: 'STRING' },
    observations_fa: { type: 'STRING' },
    nutrition_changes_en: { type: 'STRING' },
    nutrition_changes_fa: { type: 'STRING' },
    workout_changes_en: { type: 'STRING' },
    workout_changes_fa: { type: 'STRING' },
    reasoning_en: { type: 'STRING' },
    reasoning_fa: { type: 'STRING' },
  },
  required: [
    'calorie_adjustment', 'observations_en', 'observations_fa', 'nutrition_changes_en',
    'nutrition_changes_fa', 'workout_changes_en', 'workout_changes_fa', 'reasoning_en', 'reasoning_fa',
  ],
};

// ------------------------------------------------------------------- payloads --
interface VisionPayload {
  dish_summary_en?: string;
  dish_summary_fa?: string;
  items?: Partial<DetectedFoodItem>[];
  health_tip_en?: string;
  health_tip_fa?: string;
  meal_balance_score?: number;
}

interface NutritionMealPayload {
  meal_type?: string;
  name_en?: string;
  name_fa?: string;
  ingredients_en?: string;
  ingredients_fa?: string;
  prep_tip_en?: string;
  prep_tip_fa?: string;
  calories?: number;
  protein_g?: number;
  carbs_g?: number;
  fat_g?: number;
}

interface NutritionDayPayload {
  day?: string;
  day_fa?: string;
  meals?: NutritionMealPayload[];
}

interface NutritionPayload {
  title_en?: string;
  title_fa?: string;
  days?: NutritionDayPayload[];
}

interface WorkoutDayPayload {
  day?: string;
  day_fa?: string;
  is_rest?: boolean;
  focus_en?: string;
  focus_fa?: string;
  exercises?: Array<Partial<WorkoutExercise>>;
}

interface WorkoutPayload {
  title_en?: string;
  title_fa?: string;
  days?: WorkoutDayPayload[];
}

interface AdaptationPayload {
  calorie_adjustment?: number;
  observations_en?: string;
  observations_fa?: string;
  nutrition_changes_en?: string;
  nutrition_changes_fa?: string;
  workout_changes_en?: string;
  workout_changes_fa?: string;
  reasoning_en?: string;
  reasoning_fa?: string;
}

// --------------------------------------------------------------- normalizers --
function normalizeVision(raw: VisionPayload): VisionAnalysis {
  const items = (raw.items ?? [])
    .map((item) => ({
      name_en: str(item.name_en) || str(item.name_fa),
      name_fa: str(item.name_fa) || str(item.name_en),
      estimated_grams: clampInt(item.estimated_grams, 5, 2000, 100),
      serving_description_en: str(item.serving_description_en) || `${clampInt(item.estimated_grams, 5, 2000, 100)} g`,
      serving_description_fa: str(item.serving_description_fa) || `${clampInt(item.estimated_grams, 5, 2000, 100)} گرم`,
      confidence: clampNumber(item.confidence, 0.3, 1, 0.8),
      estimated_calories: clampInt(item.estimated_calories, 0, 4000, 0),
      estimated_protein_g: clampInt(item.estimated_protein_g, 0, 500, 0),
      estimated_carbs_g: clampInt(item.estimated_carbs_g, 0, 800, 0),
      estimated_fat_g: clampInt(item.estimated_fat_g, 0, 400, 0),
    }))
    .filter((item) => item.name_en.length > 0);

  if (items.length === 0) throw new Error('Gemini detected no food items in this photo');

  return {
    dish_summary_en: str(raw.dish_summary_en) || items.map((i) => i.name_en).join(' + '),
    dish_summary_fa: str(raw.dish_summary_fa) || items.map((i) => i.name_fa).join(' + '),
    items,
    health_tip_en: str(raw.health_tip_en),
    health_tip_fa: str(raw.health_tip_fa),
    meal_balance_score: clampInt(raw.meal_balance_score, 1, 10, 6),
  };
}

function normalizeNutritionPlan(
  raw: NutritionPayload,
  profile: Profile,
  target: number,
  language: Language
): GeneratedNutritionPlan {
  if (!Array.isArray(raw.days) || raw.days.length < 7) {
    throw new Error('Gemini returned an incomplete nutrition plan');
  }
  enforceDietaryRules(raw, profile);

  const days: NutritionPlanDay[] = raw.days.slice(0, 7).map((rawDay, index) => {
    const byType = new Map<MealType, NutritionMealPayload>();
    for (const meal of rawDay.meals ?? []) {
      const type = meal.meal_type as MealType;
      if (MEAL_ORDER.includes(type) && !byType.has(type)) byType.set(type, meal);
    }
    if (byType.size !== MEAL_ORDER.length) {
      throw new Error(`Gemini returned an incomplete day (${rawDay.day ?? index + 1})`);
    }

    const ordered = MEAL_ORDER.map((type) => {
      const meal = byType.get(type)!;
      return {
        meal_type: type,
        name_en: str(meal.name_en) || str(meal.name_fa),
        name_fa: str(meal.name_fa) || str(meal.name_en),
        ingredients_en: str(meal.ingredients_en),
        ingredients_fa: str(meal.ingredients_fa) || str(meal.ingredients_en),
        prep_tip_en: str(meal.prep_tip_en),
        prep_tip_fa: str(meal.prep_tip_fa) || str(meal.prep_tip_en),
        calories: Math.max(0, Math.round(num(meal.calories))),
        protein_g: Math.max(0, Math.round(num(meal.protein_g))),
        carbs_g: Math.max(0, Math.round(num(meal.carbs_g))),
        fat_g: Math.max(0, Math.round(num(meal.fat_g))),
      };
    });

    const normalized = rescaleDay(ordered, target);
    return {
      day: WEEKDAYS[index].en,
      day_fa: WEEKDAYS[index].fa,
      meals: normalized,
      total_calories: normalized.reduce((sum, meal) => sum + meal.calories, 0),
    };
  });

  const titleEn = str(raw.title_en) || 'Smart 7-Day Meal Plan';
  const titleFa = str(raw.title_fa) || 'برنامه غذایی هوشمند ۷ روزه';

  return {
    title: language === 'fa' ? titleFa : titleEn,
    dailyTargetCalories: target,
    data: { days },
  };
}

/** Scale a day's meals so the calories hit the target exactly (±0%). */
function rescaleDay(meals: NutritionPlanDay['meals'], target: number): NutritionPlanDay['meals'] {
  const total = meals.reduce((sum, meal) => sum + meal.calories, 0);
  if (total <= 0) throw new Error('Gemini returned meals without calories');
  const factor = target / total;
  let assigned = 0;

  return meals.map((meal, index) => {
    const calories =
      index === meals.length - 1 ? target - assigned : Math.round(meal.calories * factor);
    assigned += calories;
    return {
      ...meal,
      calories,
      protein_g: Math.round(meal.protein_g * factor),
      carbs_g: Math.round(meal.carbs_g * factor),
      fat_g: Math.round(meal.fat_g * factor),
    };
  });
}

function normalizeWorkoutPlan(
  raw: WorkoutPayload,
  profile: Profile,
  daysPerWeek: number,
  language: Language
): GeneratedWorkoutPlan {
  if (!Array.isArray(raw.days) || raw.days.length < 7) {
    throw new Error('Gemini returned an incomplete workout plan');
  }

  const days: WorkoutDay[] = raw.days.slice(0, 7).map((rawDay, index) => {
    const isRest = index >= daysPerWeek;

    const exercises: WorkoutExercise[] = (rawDay.exercises ?? [])
      .map((exercise) => ({
        name_en: str(exercise.name_en) || str(exercise.name_fa),
        name_fa: str(exercise.name_fa) || str(exercise.name_en),
        muscle: str(exercise.muscle) || 'full body',
        muscle_fa: str(exercise.muscle_fa) || str(exercise.muscle) || 'تمام بدن',
        sets: clampInt(exercise.sets, 1, 8, 3),
        reps: str(exercise.reps) || '10-12',
        rest_seconds: clampInt(exercise.rest_seconds, 15, 300, 60),
        tip_en: str(exercise.tip_en) || str(exercise.tip_fa),
        tip_fa: str(exercise.tip_fa) || str(exercise.tip_en),
      }))
      .filter((exercise) => exercise.name_en.length > 0);

    if (!isRest && exercises.length === 0) {
      throw new Error(`Gemini returned too few exercises (${rawDay.day ?? index + 1})`);
    }
    if (!isRest && exercises.length < 3) {
      // Accept a slightly shorter session rather than discarding the whole plan.
      console.warn(`[ai] Gemini returned only ${exercises.length} exercises for ${rawDay.day ?? index + 1}`);
    }

    return {
      day: WEEKDAYS[index].en,
      day_fa: WEEKDAYS[index].fa,
      day_index: index,
      is_rest: isRest,
      focus_en: isRest ? 'Rest & Recovery' : str(rawDay.focus_en) || 'Full Body',
      focus_fa: isRest ? 'استراحت و ریکاوری' : str(rawDay.focus_fa) || 'تمام بدن',
      exercises: isRest ? [] : exercises,
    };
  });

  const titleEn = str(raw.title_en) || 'Smart Workout Plan';
  const titleFa = str(raw.title_fa) || 'برنامه تمرینی هوشمند';

  return {
    title: language === 'fa' ? titleFa : titleEn,
    data: { days },
  };
}

function normalizeAdaptation(raw: AdaptationPayload): AdaptationDecision {
  const adjustment = clampInt(raw.calorie_adjustment, -300, 300, 0);
  const decision: AdaptationDecision = {
    calorie_adjustment: adjustment,
    observations_en: str(raw.observations_en),
    observations_fa: str(raw.observations_fa) || str(raw.observations_en),
    nutrition_changes_en: str(raw.nutrition_changes_en),
    nutrition_changes_fa: str(raw.nutrition_changes_fa) || str(raw.nutrition_changes_en),
    workout_changes_en: str(raw.workout_changes_en),
    workout_changes_fa: str(raw.workout_changes_fa) || str(raw.workout_changes_en),
    reasoning_en: str(raw.reasoning_en),
    reasoning_fa: str(raw.reasoning_fa) || str(raw.reasoning_en),
  };

  if (!decision.observations_en && !decision.reasoning_en) {
    throw new Error('Gemini returned an empty adaptation review');
  }
  return decision;
}

// ------------------------------------------------------------- dietary safety --
const VEGAN_FORBIDDEN = [
  'chicken', 'beef', 'lamb', 'mutton', 'fish', 'salmon', 'tuna', 'shrimp', 'prawn', 'meat', 'turkey',
  'egg', 'yogurt', 'yoghurt', 'milk', 'cheese', 'feta', 'kashk', 'doogh', 'butter', 'honey', 'kebab',
  'مرغ', 'گوشت', 'گوسفند', 'گوساله', 'ماهی', 'سالمون', 'تن ماهی', 'میگو', 'تخم مرغ', 'تخم‌مرغ',
  'ماست', 'شیر', 'پنیر', 'کشک', 'دوغ', 'کره', 'عسل', 'کباب', 'جوجه',
];

const VEGETARIAN_FORBIDDEN = [
  'chicken', 'beef', 'lamb', 'mutton', 'fish', 'salmon', 'tuna', 'shrimp', 'prawn', 'meat', 'turkey',
  'kebab', 'مرغ', 'گوشت', 'گوسفند', 'گوساله', 'ماهی', 'سالمون', 'تن ماهی', 'میگو', 'کباب', 'جوجه',
];

const KETO_FORBIDDEN = ['rice', 'bread', 'sangak', 'barbari', 'lavash', 'potato', 'pasta', 'برنج', 'نان', 'سنگک', 'بربری', 'لواش', 'سیب زمینی', 'ماکارونی'];

function enforceDietaryRules(raw: NutritionPayload, profile: Profile): void {
  const haystack = normalizeText(
    JSON.stringify({
      names: (raw.days ?? []).flatMap((day) => (day.meals ?? []).map((meal) => `${meal.name_en} ${meal.name_fa} ${meal.ingredients_en} ${meal.ingredients_fa}`)),
    })
  );

  for (const allergy of profile.allergies) {
    const needle = normalizeText(allergy);
    const variants = new Set([needle, needle.replace(/s$/, ''), `${needle}s`]);
    for (const variant of variants) {
      if (variant.length >= 3 && containsTerm(haystack, variant)) {
        throw new Error(`Gemini plan violates the "${allergy}" allergy`);
      }
    }
  }

  const forbidden =
    profile.dietary_preference === 'vegan'
      ? VEGAN_FORBIDDEN
      : profile.dietary_preference === 'vegetarian'
        ? VEGETARIAN_FORBIDDEN
        : profile.dietary_preference === 'keto'
          ? KETO_FORBIDDEN
          : [];
  if (forbidden.length === 0) return;

  for (const term of forbidden) {
    const needle = normalizeText(term);
    if (hasNonVeganMention(haystack, needle)) {
      throw new Error(`Gemini plan violates the ${profile.dietary_preference} preference (${term})`);
    }
  }
}

/** Words that turn an animal-sounding word into a plant-based one (almond milk, soy cheese...). */
const PLANT_QUALIFIERS = [
  'plant', 'vegan', 'soy', 'soya', 'almond', 'oat', 'coconut', 'rice', 'cashew', 'hemp', 'pea',
  'flax', 'sesame', 'sunflower', 'گیاهی', 'سویا', 'بادام', 'نارگیل', 'جو', 'برنج', 'نخود', 'کنجد', 'بدون',
];

/**
 * True when the term appears at least once without a plant-based qualifier next to it,
 * so "almond milk" or "کره بادام زمینی" are not treated as dairy.
 */
function hasNonVeganMention(haystack: string, term: string): boolean {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(?:^|[^\\p{L}\\p{N}])(${escaped})(?:$|[^\\p{L}\\p{N}])`, 'gu');
  let match: RegExpExecArray | null;
  while ((match = regex.exec(haystack)) !== null) {
    const window = haystack.slice(Math.max(0, match.index - 40), match.index + match[0].length + 20);
    const qualified = PLANT_QUALIFIERS.some((qualifier) =>
      new RegExp(`(?:^|[^\\p{L}\\p{N}])${qualifier}`, 'u').test(window)
    );
    if (!qualified) return true;
  }
  return false;
}

/** Unicode-aware whole-word match so e.g. "شیر" does not match "شیرین". */
function containsTerm(haystack: string, term: string): boolean {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[^\\p{L}\\p{N}])${escaped}(?:$|[^\\p{L}\\p{N}])`, 'u').test(haystack);
}

// -------------------------------------------------------------------- helpers --
function isFatalGeminiError(error: unknown): boolean {
  return error instanceof GeminiApiError && [400, 401, 403, 404].includes(error.status);
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function num(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.round(parsed)));
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[\u200c\u200d]/g, ' ')
    .replace(/[يى]/g, 'ی')
    .replace(/[ك]/g, 'ک')
    .replace(/\s+/g, ' ')
    .trim();
}
