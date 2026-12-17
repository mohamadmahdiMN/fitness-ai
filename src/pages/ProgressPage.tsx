import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { Sparkles, TrendingUp, ArrowLeftRight } from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { useLanguageStore } from '@/store/languageStore';
import { useToastStore } from '@/store/toastStore';
import { getProgressLogs, upsertProgressLog } from '@/lib/services/progress';
import { getFoodLogsRange } from '@/lib/services/foodLogs';
import { getWorkoutCompletions, getActiveNutritionPlan, getActiveWorkoutPlan } from '@/lib/services/plans';
import { computeAnalytics, runDynamicAdaptation } from '@/lib/services/adaptation';
import type { ProgressLog, Mood, Language, AdaptationResult } from '@/lib/types';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Textarea, Select } from '@/components/ui/Input';
import { Skeleton } from '@/components/ui/Progress';
import { formatNumber, todayStr, dateMinusDays } from '@/utils/formatters';
import { errorMessage } from '@/lib/utils';

const MOODS: Mood[] = ['great', 'good', 'neutral', 'tired', 'stressed'];

export function ProgressPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, profile, refreshProfile } = useAuthStore();
  const language = useLanguageStore((s) => s.language) as Language;
  const push = useToastStore((s) => s.push);

  const [logs, setLogs] = useState<ProgressLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [adapting, setAdapting] = useState(false);
  const [adaptation, setAdaptation] = useState<AdaptationResult | null>(null);

  const [form, setForm] = useState({
    weight_kg: '' as string,
    waist_cm: '' as string,
    body_fat_pct: '' as string,
    sleep_hours: '' as string,
    energy_level: 3,
    adherence_score: 7,
    mood: 'good' as Mood,
    feedback_text: '',
  });

  useEffect(() => {
    if (!user) return;
    (async () => {
      try {
        const p = await getProgressLogs(user.id, 30);
        setLogs(p);
        const today = p.find((l) => l.logged_date === todayStr());
        if (today) {
          setForm((f) => ({
            ...f,
            weight_kg: today.weight_kg?.toString() ?? '',
            waist_cm: today.waist_cm?.toString() ?? '',
            body_fat_pct: today.body_fat_pct?.toString() ?? '',
            sleep_hours: today.sleep_hours?.toString() ?? '',
            energy_level: today.energy_level ?? 3,
            adherence_score: today.adherence_score ?? 7,
            mood: today.mood ?? 'good',
            feedback_text: today.feedback_text ?? '',
          }));
        } else if (profile?.current_weight_kg) {
          setForm((f) => ({ ...f, weight_kg: profile.current_weight_kg.toString() }));
        }
      } catch (err) {
        push(errorMessage(err, t('errors.generic')), 'error');
      } finally {
        setLoading(false);
      }
    })();
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function saveCheckin() {
    if (!user) return;
    setSaving(true);
    try {
      await upsertProgressLog(user.id, {
        logged_date: todayStr(),
        weight_kg: form.weight_kg ? +form.weight_kg : null,
        waist_cm: form.waist_cm ? +form.waist_cm : null,
        body_fat_pct: form.body_fat_pct ? +form.body_fat_pct : null,
        sleep_hours: form.sleep_hours ? +form.sleep_hours : null,
        energy_level: form.energy_level,
        adherence_score: form.adherence_score,
        mood: form.mood,
        feedback_text: form.feedback_text || null,
      });
      setLogs(await getProgressLogs(user.id, 30));
      push(t('progress.checkinSaved'));
    } catch (err) {
      push(errorMessage(err, t('errors.generic')), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function adapt() {
    if (!user || !profile) return;
    setAdapting(true);
    try {
      const [foodLogs, completions, nutritionPlan, workoutPlan] = await Promise.all([
        getFoodLogsRange(user.id, dateMinusDays(14)),
        getWorkoutCompletions(user.id, 14),
        getActiveNutritionPlan(user.id),
        getActiveWorkoutPlan(user.id),
      ]);
      if (!nutritionPlan || !workoutPlan) {
        push(t('progress.needMoreData'), 'error');
        return;
      }
      const analytics = computeAnalytics(logs, foodLogs, completions, profile);
      const result = await runDynamicAdaptation({
        profile,
        analytics,
        currentNutrition: nutritionPlan,
        currentWorkout: workoutPlan,
        userFeedback: form.feedback_text,
        language,
      });
      setAdaptation({
        previous_targets: {
          calories: profile.target_calories,
          protein_g: profile.target_protein_g,
          carbs_g: profile.target_carbs_g,
          fat_g: profile.target_fat_g,
        },
        new_targets: {
          calories: result.nutritionPlan.daily_target_calories ?? profile.target_calories,
          protein_g: result.nutritionPlan.daily_protein_g ?? profile.target_protein_g,
          carbs_g: result.nutritionPlan.daily_carbs_g ?? profile.target_carbs_g,
          fat_g: result.nutritionPlan.daily_fat_g ?? profile.target_fat_g,
        },
        observations: language === 'fa' ? result.result.observations_fa : result.result.observations_en,
        observations_fa: result.result.observations_fa,
        nutrition_changes: language === 'fa' ? result.result.nutrition_changes_fa : result.result.nutrition_changes_en,
        nutrition_changes_fa: result.result.nutrition_changes_fa,
        workout_changes: language === 'fa' ? result.result.workout_changes_fa : result.result.workout_changes_en,
        workout_changes_fa: result.result.workout_changes_fa,
        reasoning: language === 'fa' ? result.result.reasoning_fa : result.result.reasoning_en,
        reasoning_fa: result.result.reasoning_fa,
        nutrition_plan: result.nutritionPlan,
        workout_plan: result.workoutPlan,
      });
      await refreshProfile();
      push(t('common.success'));
    } catch (err) {
      push(errorMessage(err, t('errors.generic')), 'error');
    } finally {
      setAdapting(false);
    }
  }

  const weightData = useMemo(
    () => logs.filter((l) => l.weight_kg != null).map((l) => ({ date: l.logged_date, weight: l.weight_kg, waist: l.waist_cm })),
    [logs]
  );

  if (loading) return <Skeleton className="h-96" />;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-extrabold">{t('progress.title')}</h1>

      {/* Check-in */}
      <Card>
        <CardContent className="p-5">
          <h3 className="mb-4 font-bold">{t('progress.checkin')}</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label={t('progress.weight')}><Input type="number" step={0.1} value={form.weight_kg} onChange={(e) => setForm({ ...form, weight_kg: e.target.value })} /></Field>
            <Field label={t('progress.waist')}><Input type="number" step={0.5} value={form.waist_cm} onChange={(e) => setForm({ ...form, waist_cm: e.target.value })} /></Field>
            <Field label={t('progress.bodyFat')}><Input type="number" step={0.5} value={form.body_fat_pct} onChange={(e) => setForm({ ...form, body_fat_pct: e.target.value })} /></Field>
            <Field label={t('progress.sleep')}><Input type="number" step={0.5} value={form.sleep_hours} onChange={(e) => setForm({ ...form, sleep_hours: e.target.value })} /></Field>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label={t('progress.energy')}>
              <Select value={form.energy_level} onChange={(e) => setForm({ ...form, energy_level: +e.target.value })}>
                {[1, 2, 3, 4, 5].map((v) => <option key={v} value={v}>{formatNumber(v, language)}</option>)}
              </Select>
            </Field>
            <Field label={t('progress.adherence')}>
              <Select value={form.adherence_score} onChange={(e) => setForm({ ...form, adherence_score: +e.target.value })}>
                {Array.from({ length: 10 }, (_, i) => i + 1).map((v) => <option key={v} value={v}>{formatNumber(v, language)}</option>)}
              </Select>
            </Field>
            <Field label={t('progress.mood')}>
              <Select value={form.mood} onChange={(e) => setForm({ ...form, mood: e.target.value as Mood })}>
                {MOODS.map((m) => <option key={m} value={m}>{t(`progress.${m}`)}</option>)}
              </Select>
            </Field>
            <div className="flex items-end">
              <Button className="w-full" loading={saving} onClick={saveCheckin}>{t('progress.saveCheckin')}</Button>
            </div>
          </div>
          <div className="mt-3">
            <label className="mb-1.5 block text-sm font-medium">{t('progress.feedback')}</label>
            <Textarea rows={2} value={form.feedback_text} onChange={(e) => setForm({ ...form, feedback_text: e.target.value })} placeholder={t('progress.feedbackPlaceholder')} />
          </div>
        </CardContent>
      </Card>

      {/* Analytics */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardContent className="p-5">
            <h3 className="mb-4 font-bold">{t('progress.weightCurve')}</h3>
            {weightData.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-400">{t('progress.noData')}</p>
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={weightData}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-slate-200 dark:stroke-slate-800" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} domain={['dataMin - 1', 'dataMax + 1']} />
                  <Tooltip />
                  <Line type="monotone" dataKey="weight" stroke="#059669" strokeWidth={2.5} dot={false} name={t('progress.weight')} />
                  <Line type="monotone" dataKey="waist" stroke="#d97706" strokeWidth={2} dot={false} name={t('progress.waist')} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <h3 className="mb-4 flex items-center gap-2 font-bold"><TrendingUp className="size-4 text-emerald-600" />{t('progress.analytics')}</h3>
            <div className="grid grid-cols-3 gap-3 text-center">
              <Stat label={t('progress.weight')} value={logs.filter(l => l.weight_kg != null).slice(-1)[0]?.weight_kg} unit="kg" />
              <Stat label={t('progress.waist')} value={logs.filter(l => l.waist_cm != null).slice(-1)[0]?.waist_cm} unit="cm" />
              <Stat label={t('progress.energy')} value={Math.round(logs.filter(l => l.energy_level != null).reduce((a, l) => a + (l.energy_level ?? 0), 0) / Math.max(1, logs.filter(l => l.energy_level != null).length) * 10) / 10} unit="/5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Adaptation studio */}
      <Card className="border-2 border-emerald-200 dark:border-emerald-800">
        <CardContent className="p-6">
          <h3 className="flex items-center gap-2 text-lg font-bold">
            <Sparkles className="size-5 text-emerald-600" />
            {t('progress.adaptationStudio')}
          </h3>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t('progress.adaptationDesc')}</p>
          <Button size="lg" className="mt-4" loading={adapting} onClick={adapt}>
            <Sparkles className="size-4" />
            {adapting ? t('progress.adapting') : t('progress.runAdaptation')}
          </Button>

          {adaptation && (
            <div className="mt-6 space-y-4 animate-[fadeIn_0.4s_ease]">
              <h4 className="font-bold">{t('progress.beforeAfter')}</h4>
              <div className="grid gap-3 sm:grid-cols-2">
                <TargetTable title={t('progress.previous')} targets={adaptation.previous_targets} language={language} muted />
                <TargetTable title={t('progress.updated')} targets={adaptation.new_targets} language={language} />
              </div>
              <div className="space-y-2 rounded-2xl bg-slate-50 p-4 text-sm dark:bg-slate-800/60">
                <Section title={t('progress.observations')} body={adaptation.observations} />
                <Section title={t('progress.nutritionChanges')} body={adaptation.nutrition_changes} />
                <Section title={t('progress.workoutChanges')} body={adaptation.workout_changes} />
                <Section title={t('progress.reasoning')} body={adaptation.reasoning} />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" onClick={() => navigate('/nutrition')}>
                  <ArrowLeftRight className="size-4" />
                  {t('progress.goNutrition')} (v{adaptation.nutrition_plan.version})
                </Button>
                <Button variant="secondary" onClick={() => navigate('/workout')}>
                  <ArrowLeftRight className="size-4" />
                  {t('progress.goWorkout')} (v{adaptation.workout_plan.version})
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-1.5 block text-xs font-medium text-slate-500 dark:text-slate-400">{label}</label>
      {children}
    </div>
  );
}

function Stat({ label, value, unit }: { label: string; value?: number | null; unit: string }) {
  return (
    <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
      <div className="text-xs text-slate-400">{label}</div>
      <div className="text-xl font-extrabold">{value != null ? formatNumber(value, 'en', 1) : '-'}<span className="text-xs font-normal text-slate-400"> {unit}</span></div>
    </div>
  );
}

function TargetTable({ title, targets, language, muted }: { title: string; targets: { calories: number; protein_g: number; carbs_g: number; fat_g: number }; language: Language; muted?: boolean }) {
  return (
    <div className={muted ? 'rounded-2xl border border-slate-200 p-4 dark:border-slate-700 opacity-70' : 'rounded-2xl border-2 border-emerald-400 p-4'}>
      <div className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-400">{title}</div>
      <div className="grid grid-cols-4 gap-2 text-center">
        <div><div className="text-[10px] text-slate-400">kcal</div><div className="font-bold">{formatNumber(targets.calories, language)}</div></div>
        <div><div className="text-[10px] text-slate-400">P</div><div className="font-bold">{formatNumber(targets.protein_g, language)}</div></div>
        <div><div className="text-[10px] text-slate-400">C</div><div className="font-bold">{formatNumber(targets.carbs_g, language)}</div></div>
        <div><div className="text-[10px] text-slate-400">F</div><div className="font-bold">{formatNumber(targets.fat_g, language)}</div></div>
      </div>
    </div>
  );
}

function Section({ title, body }: { title: string; body: string }) {
  if (!body) return null;
  return (
    <div>
      <div className="text-xs font-bold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">{title}</div>
      <p className="mt-0.5 leading-relaxed">{body}</p>
    </div>
  );
}
