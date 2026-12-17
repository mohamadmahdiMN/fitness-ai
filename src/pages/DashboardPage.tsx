import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AreaChart, Area, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts';
import { ScanLine, MessageCircle, Droplets, Dumbbell, UtensilsCrossed, Check } from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { useLanguageStore } from '@/store/languageStore';
import { useToastStore } from '@/store/toastStore';
import { getFoodLogsRange, getDailyImageUrls } from '@/lib/services/foodLogs';
import { getProgressLogs, upsertProgressLog } from '@/lib/services/progress';
import { getActiveWorkoutPlan, saveWorkoutCompletion } from '@/lib/services/plans';
import { Card, CardContent } from '@/components/ui/Card';
import { ProgressRing, MacroBar, Skeleton } from '@/components/ui/Progress';
import { Button } from '@/components/ui/Button';
import { formatNumber, formatDate, formatDateShort, todayStr, dateMinusDays } from '@/utils/formatters';
import type { FoodLog, ProgressLog, WorkoutPlan, Language } from '@/lib/types';

export function DashboardPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, profile } = useAuthStore();
  const language = useLanguageStore((s) => s.language) as Language;
  const push = useToastStore((s) => s.push);

  const [loading, setLoading] = useState(true);
  const [todayLogs, setTodayLogs] = useState<FoodLog[]>([]);
  const [weekLogs, setWeekLogs] = useState<FoodLog[]>([]);
  const [progress, setProgress] = useState<ProgressLog[]>([]);
  const [workoutPlan, setWorkoutPlan] = useState<WorkoutPlan | null>(null);
  const [waterToday, setWaterToday] = useState(0);
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({});
  const [completing, setCompleting] = useState(false);

  const today = todayStr();

  useEffect(() => {
    if (!user || !profile) return;
    let cancelled = false;
    (async () => {
      try {
        const [t, w, p, wp] = await Promise.all([
          getFoodLogsRange(user.id, today),
          getFoodLogsRange(user.id, dateMinusDays(7)),
          getProgressLogs(user.id, 30),
          getActiveWorkoutPlan(user.id),
        ]);
        if (cancelled) return;
        const todayOnly = t.filter((l) => l.logged_date === today);
        setTodayLogs(todayOnly);
        setWeekLogs(w);
        setProgress(p);
        setWorkoutPlan(wp);
        const todayCheckin = p.find((l) => l.logged_date === today);
        setWaterToday(todayCheckin?.water_ml ?? 0);
        setImageUrls(await getDailyImageUrls(todayOnly));
      } catch (err) {
        push(err instanceof Error ? err.message : t('errors.generic'), 'error');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [user, profile, today, t, push]);

  const totals = useMemo(() => {
    return todayLogs.reduce(
      (a, l) => ({
        calories: a.calories + l.total_calories,
        protein: a.protein + l.total_protein_g,
        carbs: a.carbs + l.total_carbs_g,
        fat: a.fat + l.total_fat_g,
      }),
      { calories: 0, protein: 0, carbs: 0, fat: 0 }
    );
  }, [todayLogs]);

  const remaining = profile ? Math.max(0, profile.target_calories - totals.calories) : 0;
  const over = profile ? totals.calories > profile.target_calories : false;

  const hour = new Date().getHours();
  const greeting = hour < 12 ? t('dashboard.greetingMorning') : hour < 18 ? t('dashboard.greetingAfternoon') : t('dashboard.greetingEvening');

  async function addWater() {
    if (!user) return;
    const newVal = waterToday + 250;
    setWaterToday(newVal);
    try {
      await upsertProgressLog(user.id, { logged_date: today, water_ml: newVal });
    } catch {
      push(t('errors.generic'), 'error');
    }
  }

  async function completeWorkout() {
    if (!user || !workoutPlan) return;
    setCompleting(true);
    try {
      const todayPlanDay = workoutPlan.plan_data.days[dayIndexForDate(new Date())];
      await saveWorkoutCompletion(user.id, {
        workout_plan_id: workoutPlan.id,
        completed_date: today,
        day_index: todayPlanDay?.day_index ?? 0,
        duration_minutes: 45,
        perceived_difficulty: 3,
        completed_exercises: todayPlanDay?.exercises?.map((e) => e.name_en) ?? [],
        notes: null,
      });
      push(t('dashboard.workoutDone'));
    } catch (err) {
      push(err instanceof Error ? err.message : t('errors.generic'), 'error');
    } finally {
      setCompleting(false);
    }
  }

  if (loading || !profile) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-72" />
          <Skeleton className="h-72" />
        </div>
      </div>
    );
  }

  const weightData = progress
    .filter((p) => p.weight_kg != null)
    .map((p) => ({ date: p.logged_date, weight: p.weight_kg }));

  const weekBars = Array.from({ length: 7 }, (_, i) => {
    const d = dateMinusDays(6 - i);
    const dayLogs = weekLogs.filter((l) => l.logged_date === d);
    return {
      date: d,
      calories: dayLogs.reduce((a, l) => a + l.total_calories, 0),
    };
  });

  const todayPlanDay = workoutPlan?.plan_data?.days?.[dayIndexForDate(new Date())];

  return (
    <div className="space-y-6">
      {/* Hero */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-hero p-6 text-white shadow-glow sm:p-8">
        <div aria-hidden className="pointer-events-none absolute -top-16 end-10 size-48 rounded-full bg-white/10 blur-2xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-20 start-16 size-56 rounded-full bg-cyan-300/20 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_85%_15%,rgb(255_255_255/0.18),transparent_45%)]" />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{greeting}</h1>
            <p className="mt-1 text-sm font-medium text-emerald-50/85">{formatDate(today, language)}</p>
          </div>
          <div className="flex gap-2">
            <Button
              onClick={() => navigate('/scanner')}
              className="border border-white/40 bg-white text-emerald-700 shadow-lift hover:bg-emerald-50"
            >
              <ScanLine className="size-4" />{t('dashboard.quickScan')}
            </Button>
            <Button
              onClick={() => navigate('/coach')}
              className="border border-white/35 bg-white/15 text-white backdrop-blur hover:bg-white/25"
            >
              <MessageCircle className="size-4" />{t('dashboard.quickCoach')}
            </Button>
          </div>
        </div>
      </div>

      {/* Macro command center */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardContent className="flex flex-col items-center gap-6 p-6 sm:flex-row sm:items-center">
            <ProgressRing
              value={totals.calories}
              max={profile.target_calories}
              label={formatNumber(remaining, language)}
              sublabel={over ? t('dashboard.caloriesOver') : t('dashboard.caloriesRemaining')}
              tone={over ? 'rose' : 'emerald'}
            />
            <div className="w-full flex-1 space-y-3">
              <div className="flex justify-between text-sm">
                <span className="text-slate-500 dark:text-slate-400">{t('dashboard.eaten')}</span>
                <span className="font-bold">{formatNumber(totals.calories, language)} / {formatNumber(profile.target_calories, language)} {t('common.kcal')}</span>
              </div>
              <MacroBar label={t('onboarding.protein')} value={totals.protein} max={profile.target_protein_g} color="bg-indigo-500" />
              <MacroBar label={t('onboarding.carbs')} value={totals.carbs} max={profile.target_carbs_g} color="bg-amber-500" />
              <MacroBar label={t('onboarding.fat')} value={totals.fat} max={profile.target_fat_g} color="bg-rose-500" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex h-full flex-col justify-between p-6">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm text-slate-500 dark:text-slate-400">{t('dashboard.waterToday')}</div>
                <div className="text-3xl font-extrabold flex items-center gap-2">
                  <Droplets className="size-6 text-sky-500" />
                  {formatNumber(waterToday, language)}
                  <span className="text-sm font-medium text-slate-400">/ {formatNumber(profile.target_water_ml, language)} ml</span>
                </div>
              </div>
              <Button variant="secondary" onClick={addWater}>{t('dashboard.addGlass')}</Button>
            </div>
            <div className="mt-6 h-3 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div className="h-full rounded-full bg-sky-500 transition-all duration-700" style={{ width: `${Math.min(100, (waterToday / profile.target_water_ml) * 100)}%` }} />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Today's action cards */}
      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardContent className="p-5">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-500 dark:text-slate-400">
              <UtensilsCrossed className="size-4" />
              {t('dashboard.plannedMeals')}
            </div>
            {todayLogs.length === 0 ? (
              <p className="text-sm text-slate-400">{t('dashboard.noDataYet')}</p>
            ) : (
              <div className="space-y-2">
                {todayLogs.slice(0, 4).map((log) => (
                  <div key={log.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
                    <div className="flex items-center gap-2">
                      {imageUrls[log.id] ? (
                        <img src={imageUrls[log.id]} alt="" className="size-9 rounded-lg object-cover" />
                      ) : (
                        <div className="size-9 rounded-lg bg-slate-200 dark:bg-slate-700" />
                      )}
                      <div>
                        <div className="text-sm font-medium">{t(`scanner.${log.meal_type}`)}</div>
                        <div className="text-xs text-slate-400">{formatNumber(log.total_calories, language)} {t('common.kcal')}</div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-500 dark:text-slate-400">
              <Dumbbell className="size-4" />
              {t('dashboard.scheduledWorkout')}
            </div>
            {!workoutPlan || !todayPlanDay || todayPlanDay.is_rest ? (
              <p className="text-sm text-slate-400">{t('dashboard.restDay')}</p>
            ) : (
              <div>
                <div className="mb-1 font-bold">{language === 'fa' ? todayPlanDay.focus_fa : todayPlanDay.focus_en}</div>
                <div className="text-sm text-slate-500 dark:text-slate-400">
                  {formatNumber(todayPlanDay.exercises.length, language)} {t('workout.exercises')}
                </div>
                <Button size="sm" className="mt-3" loading={completing} onClick={completeWorkout}>
                  <Check className="size-4" />
                  {t('dashboard.markCompleted')}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Charts */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardContent className="p-5">
            <h3 className="mb-4 font-bold">{t('dashboard.weightTrend')}</h3>
            {weightData.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-400">{t('dashboard.noDataYet')}</p>
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <AreaChart data={weightData}>
                  <defs>
                    <linearGradient id="wGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#059669" stopOpacity={0.3} />
                      <stop offset="100%" stopColor="#059669" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={(v) => formatDateShort(v, language)} />
                  <YAxis domain={['dataMin - 1', 'dataMax + 1']} tick={{ fontSize: 11 }} />
                  <Tooltip labelFormatter={(v) => formatDate(v as string, language)} />
                  <ReferenceLine y={profile.target_weight_kg} stroke="#d97706" strokeDasharray="6 3" />
                  <Area type="monotone" dataKey="weight" stroke="#059669" strokeWidth={2} fill="url(#wGrad)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <h3 className="mb-4 font-bold">{t('dashboard.caloriesVsTarget')}</h3>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={weekBars}>
                <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={(v) => formatDateShort(v, language)} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip labelFormatter={(v) => formatDate(v as string, language)} />
                <ReferenceLine y={profile.target_calories} stroke="#059669" strokeDasharray="6 3" />
                <Bar dataKey="calories" fill="#0d9488" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

/** Plans store days Saturday-first; JS `getDay()` is Sunday-first. */
function dayIndexForDate(date: Date): number {
  return (date.getDay() + 1) % 7;
}