import type { Language, MealType, ProgressAnalytics, VisionAnalysis, DetectedFoodItem, WorkoutExercise } from '@/lib/types';
import type {
  AIProvider,
  AdaptationDecision,
  CoachContext,
  GeneratedNutritionPlan,
  GeneratedWorkoutPlan,
  PlanContext,
} from '@/lib/ai/types';
import { hashString, pick, sleep, clamp } from '@/lib/utils';

const WEEKDAYS_EN = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const WEEKDAYS_FA = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];

interface DishSeed {
  en: string;
  fa: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  grams: number;
}

const MOCK_DISHES: { summaryEn: string; summaryFa: string; items: DishSeed[] }[] = [
  {
    summaryEn: 'Ghormeh Sabzi stew with white rice',
    summaryFa: 'خورشت قرمه‌سبزی با برنج سفید',
    items: [
      { en: 'Ghormeh Sabzi', fa: 'قرمه سبزی', kcal: 402, protein: 22, carbs: 24, fat: 24, grams: 350 },
      { en: 'White Rice (cooked)', fa: 'برنج سفید پخته', kcal: 260, protein: 5, carbs: 56, fat: 1, grams: 200 },
    ],
  },
  {
    summaryEn: 'Joojeh Kabab with Sangak bread',
    summaryFa: 'جوجه‌کباب با نان سنگک',
    items: [
      { en: 'Joojeh Kabab', fa: 'جوجه‌کباب', kcal: 375, protein: 34, carbs: 21, fat: 15, grams: 280 },
      { en: 'Sangak Bread', fa: 'نان سنگک', kcal: 243, protein: 8, carbs: 47, fat: 2, grams: 90 },
    ],
  },
  {
    summaryEn: 'Oatmeal with banana and boiled eggs',
    summaryFa: 'جو دوسر با موز و تخم‌مرغ آب‌پز',
    items: [
      { en: 'Oats (dry)', fa: 'جو دوسر', kcal: 234, protein: 10, carbs: 40, fat: 4, grams: 60 },
      { en: 'Banana', fa: 'موز', kcal: 107, protein: 1, carbs: 27, fat: 0, grams: 120 },
      { en: 'Boiled Egg', fa: 'تخم‌مرغ آب‌پز', kcal: 155, protein: 13, carbs: 1, fat: 11, grams: 100 },
    ],
  },
  {
    summaryEn: 'Grilled chicken salad with avocado',
    summaryFa: 'سالاد مرغ گریل با آووکادو',
    items: [
      { en: 'Grilled Chicken Breast', fa: 'سینه مرغ گریل', kcal: 248, protein: 47, carbs: 0, fat: 5, grams: 150 },
      { en: 'Mixed Salad', fa: 'سالاد فصل', kcal: 40, protein: 2, carbs: 7, fat: 0, grams: 200 },
      { en: 'Avocado', fa: 'آووکادو', kcal: 160, protein: 2, carbs: 9, fat: 15, grams: 100 },
    ],
  },
  {
    summaryEn: 'Chelo Kabab Koobideh with rice',
    summaryFa: 'چلوکباب کوبیده با برنج',
    items: [
      { en: 'Chelo Kabab Koobideh', fa: 'چلوکباب کوبیده', kcal: 570, protein: 30, carbs: 54, fat: 26, grams: 400 },
      { en: 'Tomato', fa: 'گوجه فرنگی', kcal: 22, protein: 1, carbs: 5, fat: 0, grams: 120 },
    ],
  },
];

const HEALTH_TIPS: Record<Language, string[]> = {
  en: [
    'Try adding a side of fresh herbs or a Shirazi salad to boost fiber and micronutrients.',
    'Drinking a glass of water before this meal can help with portion control.',
    'Consider grilling or steaming instead of frying to reduce added fats.',
    'Pairing protein with vegetables improves satiety and blood-sugar stability.',
  ],
  fa: [
    'افزودن سبزیجات تازه یا سالاد شیرازی به این وعده، فیبر و ریزمغذی‌های آن را بالا می‌برد.',
    'نوشیدن یک لیوان آب قبل از غذا به کنترل حجم وعده کمک می‌کند.',
    'به‌جای سرخ‌کردن، گریل یا بخارپز کردن چربی اضافه را کاهش می‌دهد.',
    'همراه‌کردن پروتئین با سبزیجات، سیری و پایداری قند خون را بهتر می‌کند.',
  ],
};

export class MockAIProvider implements AIProvider {
  readonly name = 'mock';

  async analyzeFoodImage(imageBytes: Uint8Array, userHint: string | null, language: Language): Promise<VisionAnalysis> {
    await sleep(900);
    const seed = imageBytes && imageBytes.length > 0 ? hashString(arrayToKey(imageBytes)) : 0;
    const hintSeed = userHint ? hashString(userHint.toLowerCase()) : null;
    const dish = pick(MOCK_DISHES, hintSeed ?? seed);
    const tips = HEALTH_TIPS[language];
    const tipSeed = hintSeed ?? seed;
    const items: DetectedFoodItem[] = dish.items.map((it, i) => ({
      name_en: it.en,
      name_fa: it.fa,
      estimated_grams: it.grams,
      serving_description_en: `${it.grams} g`,
      serving_description_fa: `${it.grams} گرم`,
      confidence: clamp(0.82 + ((seed + i * 7) % 12) / 100, 0.5, 0.99),
      estimated_calories: it.kcal,
      estimated_protein_g: it.protein,
      estimated_carbs_g: it.carbs,
      estimated_fat_g: it.fat,
    }));
    return {
      dish_summary_en: dish.summaryEn,
      dish_summary_fa: dish.summaryFa,
      items,
      health_tip_en: pick(tips, tipSeed),
      health_tip_fa: pick(tips, tipSeed),
      meal_balance_score: 6 + (tipSeed % 4),
    };
  }

  async generateNutritionPlan(ctx: PlanContext): Promise<GeneratedNutritionPlan> {
    await sleep(700);
    const { profile, language } = ctx;
    const target = profile.target_calories;
    const isVegan = profile.dietary_preference === 'vegan';
    const isKeto = profile.dietary_preference === 'keto';

    const breakfasts = isVegan
      ? [
          { en: 'Oatmeal with banana and almonds', fa: 'جو دوسر با موز و بادام', kcal: 0.25 },
          { en: 'Whole-grain toast with peanut butter and apple', fa: 'نان تست سبوس‌دار با کره بادام‌زمینی و سیب', kcal: 0.24 },
        ]
      : isKeto
        ? [
            { en: 'Boiled eggs with avocado and walnuts', fa: 'تخم‌مرغ آب‌پز با آووکادو و گردو', kcal: 0.25 },
            { en: 'Greek yogurt with almonds and dates', fa: 'ماست یونانی با بادام و خرما', kcal: 0.24 },
          ]
        : [
            { en: 'Oatmeal with banana and boiled eggs', fa: 'جو دوسر با موز و تخم‌مرغ آب‌پز', kcal: 0.25 },
            { en: 'Barbari bread with feta cheese, walnuts and tea', fa: 'نان بربری با پنیر، گردو و چای', kcal: 0.24 },
            { en: 'Adasi with Sangak bread', fa: 'عدسی با نان سنگک', kcal: 0.22 },
          ];

    const lunches = isVegan
      ? [
          { en: 'Adas Polo with Shirazi salad', fa: 'عدس‌پلو با سالاد شیرازی', kcal: 0.35 },
          { en: 'Ash Reshteh (no kashk) with lavash', fa: 'آش رشته (بدون کشک) با لواش', kcal: 0.33 },
        ]
      : isKeto
        ? [
            { en: 'Grilled salmon with mixed salad and olive oil', fa: 'سالمون گریل با سالاد و روغن زیتون', kcal: 0.35 },
            { en: 'Grilled chicken with sauteed vegetables', fa: 'مرغ گریل با سبزیجات سرخ‌شده', kcal: 0.34 },
          ]
        : [
            { en: 'Ghormeh Sabzi with rice and Shirazi salad', fa: 'قرمه‌سبزی با برنج و سالاد شیرازی', kcal: 0.35 },
            { en: 'Joojeh Kabab with rice and grilled tomato', fa: 'جوجه‌کباب با برنج و گوجه گریل', kcal: 0.36 },
            { en: 'Zereshk Polo ba Morgh with yogurt', fa: 'زرشک‌پلو با مرغ و ماست', kcal: 0.34 },
            { en: 'Chelo Kabab Koobideh with Doogh', fa: 'چلوکباب کوبیده با دوغ', kcal: 0.36 },
          ];

    const dinners = isVegan
      ? [
          { en: 'Lentil stew with brown rice', fa: 'خوراک عدس با برنج قهوه‌ای', kcal: 0.3 },
          { en: 'Kuku Sabzi with Sangak and tomato', fa: 'کوکو سبزی با سنگک و گوجه', kcal: 0.28 },
        ]
      : isKeto
        ? [
            { en: 'Omelette with feta and herbs', fa: 'املت با پنیر و سبزی', kcal: 0.3 },
            { en: 'Tuna salad with avocado', fa: 'سالاد تن ماهی با آووکادو', kcal: 0.29 },
          ]
        : [
            { en: 'Mirza Ghasemi with Sangak and grilled chicken', fa: 'میرزا قاسمی با سنگک و مرغ گریل', kcal: 0.3 },
            { en: 'Kuku Sabzi with Sangak and Mast-o-Khiar', fa: 'کوکو سبزی با سنگک و ماست و خیار', kcal: 0.28 },
            { en: 'Gheimeh with rice', fa: 'قیمه با برنج', kcal: 0.31 },
          ];

    const snacks = isKeto
      ? [{ en: 'A handful of almonds', fa: 'مشتی بادام', kcal: 0.1 }]
      : [{ en: 'A handful of pistachios and an apple', fa: 'مشتی پسته و یک سیب', kcal: 0.1 }, { en: 'Greek yogurt with honey', fa: 'ماست یونانی با عسل', kcal: 0.09 }];

    const days = WEEKDAYS_EN.map((dayEn, i) => {
      const b = pick(breakfasts, i);
      const l = pick(lunches, i);
      const d = pick(dinners, i);
      const s = pick(snacks, i);
      const parts = [
        mk(b, target, 'breakfast'),
        mk(l, target, 'lunch'),
        mk(d, target, 'dinner'),
        mk(s, target, 'snack'),
      ];
      return {
        day: dayEn,
        day_fa: WEEKDAYS_FA[i],
        meals: parts,
        total_calories: parts.reduce((a, m) => a + m.calories, 0),
      };
    });

    const title = language === 'fa' ? 'برنامه غذایی هوشمند ۷ روزه' : 'Smart 7-Day Meal Plan';
    return { title, dailyTargetCalories: target, data: { days } };

    function mk(m: { en: string; fa: string; kcal: number }, target: number, mealType: MealType) {
      const kcal = Math.round(target * m.kcal);
      const protein = Math.round(kcal * 0.28 / 4);
      const carbs = Math.round(kcal * 0.44 / 4);
      const fat = Math.round(kcal * 0.28 / 9);
      const ingredientsEn = 'Fresh ingredients per recipe, scaled to your targets';
      const ingredientsFa = 'مواد تازه طبق دستور، متناسب با اهداف شما';
      const tipsEn = mealType === 'breakfast'
        ? 'Prep the night before to save time.'
        : 'Cook with minimal oil and add fresh herbs at the end.';
      const tipsFa = mealType === 'breakfast'
        ? 'شب قبل آماده کنید تا صبح صرفه‌جویی در زمان داشته باشید.'
        : 'با کمترین روغن بپزید و سبزی تازه را در انتها اضافه کنید.';
      return {
        meal_type: mealType,
        name_en: m.en,
        name_fa: m.fa,
        ingredients_en: ingredientsEn,
        ingredients_fa: ingredientsFa,
        prep_tip_en: tipsEn,
        prep_tip_fa: tipsFa,
        calories: kcal,
        protein_g: protein,
        carbs_g: carbs,
        fat_g: fat,
      };
    }
  }

  async generateWorkoutPlan(ctx: PlanContext): Promise<GeneratedWorkoutPlan> {
    await sleep(700);
    const { profile, language } = ctx;
    const loc = profile.workout_location;
    const days = profile.workout_days_per_week;

    interface WorkoutBlock { focusEn: string; focusFa: string; exercises: WorkoutExercise[] }
    const gym: WorkoutBlock[] = [
      {
        focusEn: 'Chest & Triceps', focusFa: 'سینه و پشت‌بازو',
        exercises: [
          ex('Bench Press', 'پرس سینه', 'chest', 'سینه', 4, '8-10', 90, 'Keep wrists stacked over elbows.', 'مچ را دقیقا بالای آرنج نگه دارید.'),
          ex('Incline Dumbbell Press', 'پرس بالاسینه دمبل', 'chest', 'سینه', 3, '10-12', 75, 'Squeeze at the top of each rep.', 'در بالای حرکت عضله را منقبض کنید.'),
          ex('Triceps Rope Pushdown', 'پشت‌بازو سیم‌کش', 'triceps', 'پشت‌بازو', 3, '12-15', 60, 'Elbows stay pinned to your sides.', 'آرنج‌ها چسبیده به بدن بمانند.'),
        ],
      },
      {
        focusEn: 'Back & Biceps', focusFa: 'زیربغل و جلوبازو',
        exercises: [
          ex('Lat Pulldown', 'زیربغل سیم‌کش', 'back', 'زیربغل', 4, '8-12', 90, 'Pull with elbows, not hands.', 'با آرنج بکشید نه با دست.'),
          ex('Seated Row', 'قایقی نشسته', 'back', 'زیربغل', 3, '10-12', 75, 'Chest up, shoulders back.', 'سینه بالا، شانه‌ها به عقب.'),
          ex('Dumbbell Curls', 'جلوبازو دمبل', 'biceps', 'جلوبازو', 3, '12', 60, 'No swinging — slow negatives.', 'بدون تاب دادن — منفی آهسته.'),
        ],
      },
      {
        focusEn: 'Legs & Core', focusFa: 'پا و شکم',
        exercises: [
          ex('Squat', 'اسکات', 'quads', 'چهارسر', 4, '8-10', 90, 'Depth over load — full range.', 'عمق مهم‌تر از وزنه — دامنه کامل.'),
          ex('Leg Press', 'پرس پا', 'quads', 'چهارسر', 3, '10-12', 75, 'Knees track over toes.', 'زانوها در راستای پنجه.'),
          ex('Plank', 'پلانک', 'core', 'شکم', 3, '45-60 sec', 45, 'Brace your core like a punch is coming.', 'شکم را سفت کنید.'),
        ],
      },
    ];

    const home: WorkoutBlock[] = [
      {
        focusEn: 'Full Body A', focusFa: 'تمام بدن A',
        exercises: [
          ex('Push-ups', 'شنا سوئدی', 'chest', 'سینه', 4, '10-15', 60, 'Body in one straight line.', 'بدن در یک خط صاف.'),
          ex('Bodyweight Squats', 'اسکات بدون وزنه', 'quads', 'چهارسر', 4, '15-20', 60, 'Sit back through the heels.', 'با پاشنه به عقب بنشینید.'),
          ex('Plank', 'پلانک', 'core', 'شکم', 3, '30-45 sec', 45, 'Keep hips level.', 'لگن هم‌سطح بماند.'),
        ],
      },
      {
        focusEn: 'Full Body B', focusFa: 'تمام بدن B',
        exercises: [
          ex('Lunges', 'لانج', 'quads', 'چهارسر', 3, '12 each leg', 60, 'Front knee stays over ankle.', 'زانوی جلو روی مچ پا.'),
          ex('Superman Hold', 'سوپرمن', 'back', 'کمر', 3, '30 sec', 45, 'Lift with the upper back, not the neck.', 'با پشت بالا بلند شوید نه گردن.'),
          ex('Glute Bridge', 'پل باسن', 'glutes', 'باسن', 3, '15', 45, 'Squeeze glutes at the top.', 'در بالا باسن را منقبض کنید.'),
        ],
      },
      {
        focusEn: 'Core & Cardio', focusFa: 'شکم و هوازی',
        exercises: [
          ex('Mountain Climbers', 'کوهنورد', 'core', 'شکم', 4, '30 sec', 45, 'Hips stay low and stable.', 'لگن پایین و ثابت.'),
          ex('Jumping Jacks', 'پروانه', 'cardio', 'هوازی', 4, '45 sec', 45, 'Land softly on the toes.', 'نرم روی پنجه فرود بیایید.'),
        ],
      },
    ];

    const pool = loc === 'gym' ? gym : home;
    const planDays = WEEKDAYS_EN.slice(0, 7).map((dayEn, i) => {
      if (i >= days) {
        return { day: dayEn, day_fa: WEEKDAYS_FA[i], day_index: i, is_rest: true, focus_en: 'Rest & Recovery', focus_fa: 'استراحت و ریکاوری', exercises: [] };
      }
      const block = pool[i % pool.length];
      return {
        day: dayEn,
        day_fa: WEEKDAYS_FA[i],
        day_index: i,
        is_rest: false,
        focus_en: block.focusEn,
        focus_fa: block.focusFa,
        exercises: block.exercises,
      };
    });

    const title = language === 'fa' ? 'برنامه تمرینی هوشمند' : 'Smart Workout Plan';
    return { title, data: { days: planDays } };
  }

  async adaptPlans(
    ctx: PlanContext,
    analytics: ProgressAnalytics
  ): Promise<AdaptationDecision> {
    await sleep(600);
    const { profile } = ctx;
    let adjustment = 0;
    const obsEn: string[] = [];
    const obsFa: string[] = [];

    if (profile.fitness_goal === 'weight_loss' && analytics.plateau) {
      adjustment = -150;
      obsEn.push('Your weight has been stable for over a week — a classic plateau.');
      obsFa.push('وزن شما بیش از یک هفته ثابت مانده — یک تثبیت کلاسیک.');
      obsEn.push('Metabolic adaptation to the current intake is likely.');
      obsFa.push('احتمالا سازگاری متابولیک با رژیم فعلی رخ داده است.');
    } else if (profile.fitness_goal === 'muscle_gain' && analytics.weight_delta <= 0) {
      adjustment = +200;
      obsEn.push('Weight has not moved up yet, so we will add fuel for growth.');
      obsFa.push('وزن هنوز افزایش نیافته، بنابراین کالری رشد را افزایش می‌دهیم.');
    } else if (profile.fitness_goal === 'weight_loss' && analytics.weekly_rate > 0.9) {
      adjustment = +120;
      obsEn.push('Current loss rate is faster than the safe range — slightly raising calories.');
      obsFa.push('سرعت کاهش وزن بیشتر از محدوده سالم است — کالری را کمی افزایش می‌دهیم.');
    } else {
      obsEn.push('Progress is on track — keeping calories nearly unchanged.');
      obsFa.push('روند پیشرفت مناسب است — کالری تقریبا بدون تغییر می‌ماند.');
    }

    if (analytics.workouts_planned > 0 && analytics.workouts_completed / analytics.workouts_planned < 0.5) {
      obsEn.push('Workout adherence was low this cycle.');
      obsFa.push('میزان تمرین در این دوره کم بوده است.');
    }

    if (analytics.avg_energy !== null && analytics.avg_energy <= 2.5) {
      obsEn.push('Energy levels are trending low; better sleep and a small calorie bump will help.');
      obsFa.push('سطح انرژی رو به کاهش است؛ خواب بهتر و افزایش اندک کالری کمک می‌کند.');
      if (adjustment >= 0) adjustment += 100;
    }

    adjustment = clamp(adjustment, -300, 300);
    const bmrFloor = profile.bmr;

    const newCalories = Math.max(bmrFloor, profile.target_calories + adjustment);
    const finalAdjustment = newCalories - profile.target_calories;

    const nutritionEn = finalAdjustment !== 0
      ? `Daily calories adjusted by ${finalAdjustment > 0 ? '+' : ''}${finalAdjustment} kcal; macros recalculated.`
      : 'Calories stay the same; meal timing tips refreshed.';
    const nutritionFa = finalAdjustment !== 0
      ? `کالری روزانه ${Math.abs(finalAdjustment)} کیلوکالری ${finalAdjustment > 0 ? 'افزایش' : 'کاهش'} یافت؛ درشت‌مغذی‌ها بازمحاسبه شدند.`
      : 'کالری بدون تغییر؛ توصیه‌های زمان‌بندی وعده‌ها تازه‌سازی شد.';

    const workoutEn = analytics.workouts_planned > 0 && analytics.workouts_completed / analytics.workouts_planned < 0.5
      ? 'Workout split simplified to shorter, more doable sessions.'
      : 'Workout split refreshed with new accessory exercises and rest guidance.';
    const workoutFa = analytics.workouts_planned > 0 && analytics.workouts_completed / analytics.workouts_planned < 0.5
      ? 'برنامه تمرینی ساده‌تر شد تا انجامش آسان‌تر باشد.'
      : 'تمرینات کمکی و راهنمای استراحت تازه‌سازی شدند.';

    const reasoningEn = `Based on a ${analytics.weight_delta >= 0 ? '+' : ''}${analytics.weight_delta} kg change over the review window, ${analytics.workouts_completed}/${analytics.workouts_planned} workouts completed, and average intake of ${analytics.avg_calories ?? 'n/a'} kcal, the engine adjusted targets within safe limits (never below BMR).`;
    const reasoningFa = `بر اساس تغییر ${analytics.weight_delta} کیلوگرمی در بازه بررسی، ${analytics.workouts_completed} از ${analytics.workouts_planned} تمرین انجام‌شده و میانگین مصرف ${analytics.avg_calories ?? 'نامشخص'} کیلوکالری، موتور هوشمند اهداف را در محدوده ایمن (هرگز کمتر از متابولیسم پایه) تنظیم کرد.`;

    return {
      calorie_adjustment: finalAdjustment,
      observations_en: obsEn.join(' '),
      observations_fa: obsFa.join(' '),
      nutrition_changes_en: nutritionEn,
      nutrition_changes_fa: nutritionFa,
      workout_changes_en: workoutEn,
      workout_changes_fa: workoutFa,
      reasoning_en: reasoningEn,
      reasoning_fa: reasoningFa,
    };
  }

  async *streamCoachChat(messages: { role: string; content: string }[], userContext: CoachContext): AsyncGenerator<string> {
    const last = messages[messages.length - 1];
    const q = last?.content ?? '';
    const name = userContext.name || (userContext.language === 'fa' ? 'دوست عزیز' : 'friend');
    let reply: string;

    const remaining = userContext.remainingCalories;
    const remainingFa = remaining !== null ? `${remaining.toLocaleString('fa-IR')} کیلوکالری` : 'نامشخص';
    const remainingEn = remaining !== null ? `${remaining.toLocaleString('en-US')} kcal` : 'unknown';

    if (/water|آب/.test(q)) {
      reply = userContext.language === 'fa'
        ? `برای آب‌رسانی بدن، هدف روزانه شما حدود هدف برنامه است. اگر بعد از تمرین هستید، ۲۵۰ تا ۵۰۰ میلی‌لیتر اضافه بنوشید.`
        : `For hydration, aim for your plan's daily target. If you just trained, add 250-500 ml on top.`;
    } else if (/protein|پروتئین|dinner|شام/i.test(q)) {
      reply = userContext.language === 'fa'
        ? `با توجه به ${remainingFa} کالری باقی‌مانده امروز، یک شام ایرانی پرپروتئین عالی می‌تواند «خوراک مرغ گریل با ماست و خیار» یا «کوکو سبزی با ماست یونانی» باشد. هر دو حدود ۴۰۰ تا ۵۰۰ کیلوکالری و بالای ۳۰ گرم پروتئین دارند و کاملا با هدف ${userContext.goalLabelFa} شما هماهنگ‌اند.`
        : `Given your remaining ${remainingEn} today, a great high-protein option is "grilled chicken with Mast-o-Khiar" or "Kuku Sabzi with Greek yogurt" — around 400-500 kcal with 30+ g protein, perfectly aligned with your ${userContext.goalLabel} goal.`;
    } else if (/calorie|کالری|remaining|باقی/.test(q)) {
      reply = userContext.language === 'fa'
        ? `امروز ${userContext.todayCalories?.toLocaleString('fa-IR') ?? 0} کیلوکالری ثبت کرده‌اید و حدود ${remainingFa} برای امروز دارید. اگر یک وعده سبک می‌خواهید، سالاد شیرازی با تخم‌مرغ آب‌پز انتخاب خوبی است.`
        : `You've logged ${userContext.todayCalories?.toLocaleString('en-US') ?? 0} kcal today with about ${remainingEn} remaining. For a light bite, a Shirazi salad with a boiled egg works well.`;
    } else if (/motivat|انگیزه|tired|خسته/.test(q)) {
      reply = userContext.language === 'fa'
        ? `کاملا طبیعی است که بعضی روزها انرژی کم باشد ${name}. مهم همان ثبات است: حتی یک تمرین ۱۵ دقیقه‌ای هم حساب می‌شود. نفس عمیق بکشید و فقط شروع کنید.`
        : `It's completely normal to feel low some days, ${name}. Consistency matters most: even a 15-minute session counts. Take a deep breath and just start.`;
    } else {
      reply = userContext.language === 'fa'
        ? `سلام ${name}! من مربی هوشمند تو هستم و پروفایل زنده‌ات را می‌بینم: هدف ${userContext.goalLabelFa} و حدود ${remainingFa} کالری باقی‌مانده امروز. در مورد برنامه غذایی، تمرین یا انگیزه هر سوالی داری بپرس.`
        : `Hi ${name}! I'm your smart coach and I can see your live profile: a ${userContext.goalLabel} goal with about ${remainingEn} left today. Ask me anything about your meal plan, workouts, or motivation.`;
    }

    // stream word by word
    const words = reply.split(' ');
    for (let i = 0; i < words.length; i++) {
      await sleep(30);
      yield (i === 0 ? '' : ' ') + words[i];
    }
  }
}

function ex(nameEn: string, nameFa: string, muscle: string, muscleFa: string, sets: number, reps: string, rest: number, tipEn: string, tipFa: string) {
  return { name_en: nameEn, name_fa: nameFa, muscle, muscle_fa: muscleFa, sets, reps, rest_seconds: rest, tip_en: tipEn, tip_fa: tipFa };
}

function arrayToKey(bytes: Uint8Array): string {
  // sample the array for a stable lightweight key
  const samples: string[] = [];
  const step = Math.max(1, Math.floor(bytes.length / 32));
  for (let i = 0; i < bytes.length && samples.length < 32; i += step) {
    samples.push(String(bytes[i]));
  }
  return samples.join(',') + ':' + bytes.length;
}
