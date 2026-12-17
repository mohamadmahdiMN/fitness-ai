import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Sparkles, Dumbbell, Timer, Check, History, RotateCcw, Lightbulb } from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { useLanguageStore } from '@/store/languageStore';
import { useToastStore } from '@/store/toastStore';
import {
  getActiveWorkoutPlan, generateWorkoutPlan, saveWorkoutCompletion, getWorkoutCompletions,
} from '@/lib/services/plans';
import type { WorkoutPlan, Language, WorkoutCompletion } from '@/lib/types';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { Input, Textarea } from '@/components/ui/Input';
import { Skeleton } from '@/components/ui/Progress';
import { formatNumber, todayStr, dateMinusDays } from '@/utils/formatters';
import { cn } from '@/utils/cn';
import { errorMessage } from '@/lib/utils';

export function WorkoutPlanPage() {
  const { t } = useTranslation();
  const { user, profile } = useAuthStore();
  const language = useLanguageStore((s) => s.language) as Language;
  const push = useToastStore((s) => s.push);

  const [plan, setPlan] = useState<WorkoutPlan | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [dayIndex, setDayIndex] = useState(0);
  const [sessionMode, setSessionMode] = useState(false);
  const [checked, setChecked] = useState<Record<number, boolean>>({});
  const [restEnd, setRestEnd] = useState<number | null>(null);
  const [restLeft, setRestLeft] = useState(0);
  const [completeOpen, setCompleteOpen] = useState(false);
  const [duration, setDuration] = useState(45);
  const [difficulty, setDifficulty] = useState(3);
  const [notes, setNotes] = useState('');
  const [completions, setCompletions] = useState<WorkoutCompletion[]>([]);

  async function load() {
    if (!user) return;
    setLoading(true);
    try {
      const [p, c] = await Promise.all([getActiveWorkoutPlan(user.id), getWorkoutCompletions(user.id, 30)]);
      setPlan(p);
      setCompletions(c);
    } catch (err) {
      push(errorMessage(err, t('errors.generic')), 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (restEnd === null) return;
    const iv = setInterval(() => {
      const left = Math.max(0, Math.ceil((restEnd - Date.now()) / 1000));
      setRestLeft(left);
      if (left === 0) {
        setRestEnd(null);
        try { (window as unknown as { fitaiBeep?: () => void }).fitaiBeep?.(); } catch { /* noop */ }
      }
    }, 250);
    return () => clearInterval(iv);
  }, [restEnd]);

  async function regenerate() {
    if (!user || !profile) return;
    setGenerating(true);
    try {
      await generateWorkoutPlan(profile, language);
      await load();
      push(t('common.success'));
    } catch (err) {
      push(errorMessage(err, t('errors.generic')), 'error');
    } finally {
      setGenerating(false);
    }
  }

  async function submitCompletion() {
    if (!user || !plan) return;
    try {
      const day = plan.plan_data.days[dayIndex];
      await saveWorkoutCompletion(user.id, {
        workout_plan_id: plan.id,
        completed_date: todayStr(),
        day_index: day.day_index,
        duration_minutes: duration,
        perceived_difficulty: difficulty,
        completed_exercises: day.exercises.filter((_, i) => checked[i]).map((e) => e.name_en),
        notes: notes || null,
      });
      setCompleteOpen(false);
      setSessionMode(false);
      setChecked({});
      push(t('workout.completedToast'));
      await load();
    } catch (err) {
      push(errorMessage(err, t('errors.generic')), 'error');
    }
  }

  const heatmap = useMemo(() => {
    const done = new Set(completions.map((c) => c.completed_date));
    return Array.from({ length: 30 }, (_, i) => {
      const d = dateMinusDays(29 - i);
      return { date: d, done: done.has(d) };
    });
  }, [completions]);

  if (loading) return <Skeleton className="h-96" />;

  if (!plan) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <Dumbbell className="mb-4 size-12 text-slate-300" />
        <h2 className="text-lg font-bold">{t('workout.none')}</h2>
        <p className="mt-1 mb-6 text-sm text-slate-500">{t('workout.noneDesc')}</p>
        <Button loading={generating} onClick={regenerate}><Sparkles className="size-4" />{t('workout.generate')}</Button>
      </div>
    );
  }

  const days = plan.plan_data?.days ?? [];
  const day = days[dayIndex];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-extrabold">{plan.title}</h1>
            <Badge tone="emerald">v{formatNumber(plan.version, language)}</Badge>
            {plan.adaptation_reason && <Badge tone="amber">{t('nutrition.adapted')}</Badge>}
            <Badge tone={plan.ai_provider_used === 'gemini' ? 'emerald' : 'slate'}>
              {t(plan.ai_provider_used === 'gemini' ? 'common.liveAI' : 'common.demoMode')}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {formatNumber(plan.days_per_week ?? 0, language)} {t('common.days')} · {plan.location?.replace(/_/g, ' ')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {sessionMode ? (
            <>
              <Button variant="ghost" size="sm" onClick={() => setSessionMode(false)}>{t('workout.exitSession')}</Button>
              <Button size="sm" onClick={() => setCompleteOpen(true)}><Check className="size-4" />{t('workout.completeWorkout')}</Button>
            </>
          ) : (
            <Button variant="secondary" size="sm" onClick={() => { setSessionMode(true); setChecked({}); }}>
              <Dumbbell className="size-4" />{t('workout.session')}
            </Button>
          )}
          <Button size="sm" loading={generating} onClick={regenerate}><Sparkles className="size-4" />{t('workout.regenerate')}</Button>
        </div>
      </div>

      {/* Day tabs */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {days.map((d, i) => (
          <button
            key={i}
            onClick={() => setDayIndex(i)}
            className={cn(
              'shrink-0 rounded-xl px-4 py-2 text-sm font-semibold transition-colors',
              d.is_rest && 'opacity-70',
              dayIndex === i
                ? 'bg-emerald-600 text-white'
                : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
            )}
          >
            {language === 'fa' ? d.day_fa : d.day}
          </button>
        ))}
      </div>

      {day && (day.is_rest ? (
        <Card>
          <CardContent className="flex flex-col items-center py-14 text-center text-slate-400">
            <History className="mb-3 size-10" />
            <p className="text-sm">{t('workout.restDay')}</p>
          </CardContent>
        </Card>
      ) : (
        <>
          <Badge tone="indigo">{language === 'fa' ? day.focus_fa : day.focus_en}</Badge>
          <div className="grid gap-3 sm:grid-cols-2">
            {day.exercises.map((ex, i) => (
              <Card key={i} className={cn('transition-all', checked[i] && 'border-emerald-400 bg-emerald-50/50 dark:bg-emerald-900/10')}>
                <CardContent className="flex items-start gap-3 p-4">
                  {sessionMode && (
                    <button
                      onClick={() => setChecked((c) => ({ ...c, [i]: !c[i] }))}
                      className={cn(
                        'mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md border-2 transition-colors',
                        checked[i] ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-300 dark:border-slate-600'
                      )}
                      aria-label="toggle"
                    >
                      {checked[i] && <Check className="size-4" />}
                    </button>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold">{language === 'fa' ? ex.name_fa : ex.name_en}</span>
                      <Badge tone="slate">{language === 'fa' ? ex.muscle_fa : ex.muscle}</Badge>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-3 text-xs text-slate-500 dark:text-slate-400">
                      <span>{formatNumber(ex.sets, language)} {t('workout.sets')} × {ex.reps} {t('workout.reps')}</span>
                      <span className="flex items-center gap-1"><Timer className="size-3.5" />{formatNumber(ex.rest_seconds, language)}{t('workout.seconds')} {t('workout.restSec')}</span>
                    </div>
                    <p className="mt-2 flex items-start gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
                      <Lightbulb className="mt-0.5 size-3.5 shrink-0" />
                      <span>{language === 'fa' ? ex.tip_fa : ex.tip_en}</span>
                    </p>
                  </div>
                  {sessionMode && (
                    <div className="flex flex-col gap-1">
                      <button
                        onClick={() => { setRestEnd(Date.now() + ex.rest_seconds * 1000); setRestLeft(ex.rest_seconds); }}
                        className="rounded-lg bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
                      >
                        {t('workout.startRest')}
                      </button>
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        </>
      ))}

      {/* Rest timer overlay */}
      {restEnd !== null && (
        <div className="fixed inset-x-0 bottom-16 z-40 flex justify-center lg:bottom-6">
          <div className="flex items-center gap-3 rounded-2xl bg-slate-900 px-5 py-3 text-white shadow-xl">
            <Timer className="size-5 text-emerald-400" />
            <span className="text-2xl font-extrabold tabular-nums">{formatNumber(restLeft, 'en')}</span>
            <button onClick={() => setRestEnd(null)} className="rounded-lg p-1.5 hover:bg-white/10"><RotateCcw className="size-4" /></button>
          </div>
        </div>
      )}

      {/* Consistency heatmap */}
      <Card>
        <CardContent className="p-5">
          <h3 className="mb-3 font-bold">{t('workout.consistency')}</h3>
          <div className="flex flex-wrap gap-1.5">
            {heatmap.map((d) => (
              <div
                key={d.date}
                title={d.date}
                className={cn(
                  'size-5 rounded-md transition-colors',
                  d.done ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-800'
                )}
              />
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Completion modal */}
      <Modal open={completeOpen} onClose={() => setCompleteOpen(false)} title={t('workout.completeWorkout')}>
        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-sm font-medium">{t('workout.duration')}</label>
            <Input type="number" min={5} max={180} value={duration} onChange={(e) => setDuration(+e.target.value)} />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium">{t('workout.difficulty')}</label>
            <div className="flex gap-1.5">
              {[1, 2, 3, 4, 5].map((v) => (
                <button
                  key={v}
                  onClick={() => setDifficulty(v)}
                  className={cn(
                    'flex-1 rounded-xl py-2 text-sm font-bold transition-colors',
                    difficulty === v ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-500 dark:bg-slate-800'
                  )}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium">{t('workout.notes')}</label>
            <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <Button className="w-full" onClick={submitCompletion}>{t('common.confirm')}</Button>
        </div>
      </Modal>
    </div>
  );
}
