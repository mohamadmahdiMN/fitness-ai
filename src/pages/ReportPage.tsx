import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Activity, CalendarDays, ClipboardList, Dumbbell, History, Info,
  Printer, Target, TrendingUp, UtensilsCrossed, type LucideIcon,
} from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { useLanguageStore } from '@/store/languageStore';
import { useToastStore } from '@/store/toastStore';
import { getProgressLogs } from '@/lib/services/progress';
import { getFoodLogsRange } from '@/lib/services/foodLogs';
import { getWorkoutCompletions, getNutritionHistory, getWorkoutHistory } from '@/lib/services/plans';
import { computeAnalytics } from '@/lib/services/adaptation';
import type { Language, NutritionPlan, ProgressAnalytics, WorkoutPlan } from '@/lib/types';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Progress';
import { formatNumber, formatDate, todayStr, dateMinusDays } from '@/utils/formatters';
import { errorMessage } from '@/lib/utils';

/**
 * Printable progress report for clinics, gyms, insurers and corporate-wellness
 * programs (PDF §1 markets): profile metrics, daily targets, 14-day adherence
 * analytics and the full plan-adaptation history. Read-only; includes a
 * non-diagnostic disclaimer.
 *
 * Layout discipline: every number goes through MetricCard (label above,
 * tabular value + unit, fixed rhythm) and every section through SectionCard
 * (icon chip + title + divider), so numbers/text never mix or drift.
 */

function SectionCard({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: ReactNode }) {
  return (
    <Card className="break-inside-avoid print:shadow-none">
      <CardContent className="space-y-5 p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-brand text-white shadow-glow">
            <Icon className="size-[18px]" />
          </span>
          <h3 className="shrink-0 font-extrabold">{title}</h3>
          <span aria-hidden className="h-px flex-1 bg-slate-200/80 dark:bg-slate-700/70" />
        </div>
        {children}
      </CardContent>
    </Card>
  );
}

function GroupLabel({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 pt-1">
      <span className="shrink-0 text-xs font-bold text-slate-400 dark:text-slate-500">{children}</span>
      <span aria-hidden className="h-px flex-1 bg-slate-100 dark:bg-slate-800" />
    </div>
  );
}

interface MetricSpec {
  label: string;
  value: number | null;
  unit?: string;
  digits?: number;
  signed?: boolean;
}

function MetricCard({ label, value, unit, digits = 0, signed = false, language }: MetricSpec & { language: Language }) {
  const display = value == null
    ? '—'
    : `${signed && value > 0 ? '+' : ''}${formatNumber(value, language, digits)}`;
  return (
    <div className="flex min-h-[5.75rem] flex-col items-center justify-center gap-1.5 rounded-2xl border border-slate-200/60 bg-slate-50/70 px-3 py-3.5 text-center dark:border-slate-800 dark:bg-slate-800/50">
      <div className="text-[11px] font-semibold leading-snug text-slate-500 dark:text-slate-400">{label}</div>
      <div className="tnum flex items-baseline justify-center gap-1 leading-none">
        <span className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-2xl">{display}</span>
        {unit && value != null && <span className="text-xs font-medium text-slate-400 dark:text-slate-500">{unit}</span>}
      </div>
    </div>
  );
}

export function ReportPage() {
  const { t } = useTranslation();
  const { user, profile } = useAuthStore();
  const language = useLanguageStore((s) => s.language) as Language;
  const push = useToastStore((s) => s.push);

  const [loading, setLoading] = useState(true);
  const [analytics, setAnalytics] = useState<ProgressAnalytics | null>(null);
  const [nutritionHistory, setNutritionHistory] = useState<NutritionPlan[]>([]);
  const [workoutHistory, setWorkoutHistory] = useState<WorkoutPlan[]>([]);

  useEffect(() => {
    if (!user || !profile) return;
    let cancelled = false;
    (async () => {
      try {
        const [logs, foodLogs, completions, nHist, wHist] = await Promise.all([
          getProgressLogs(user.id, 30),
          getFoodLogsRange(user.id, dateMinusDays(14)),
          getWorkoutCompletions(user.id, 14),
          getNutritionHistory(user.id),
          getWorkoutHistory(user.id),
        ]);
        if (cancelled) return;
        setAnalytics(computeAnalytics(logs, foodLogs, completions, profile));
        setNutritionHistory(nHist);
        setWorkoutHistory(wHist);
      } catch (err) {
        push(errorMessage(err, t('errors.generic')), 'error');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [user?.id, profile?.user_id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading || !profile) return <Skeleton className="h-96" />;

  const lang = language;
  const pct = lang === 'fa' ? '٪' : '%';
  const m = (spec: MetricSpec) => <MetricCard key={spec.label} {...spec} language={lang} />;

  const bodyMetrics: MetricSpec[] = [
    { label: t('onboarding.age'), value: profile.age },
    { label: t('onboarding.height'), value: profile.height_cm, unit: 'cm' },
    { label: t('onboarding.currentWeight'), value: profile.current_weight_kg, unit: 'kg', digits: 1 },
    { label: t('onboarding.targetWeight'), value: profile.target_weight_kg, unit: 'kg', digits: 1 },
  ];
  const energyMetrics: MetricSpec[] = [
    { label: t('onboarding.bmi'), value: profile.bmi, digits: 1 },
    { label: t('onboarding.bmr'), value: profile.bmr, unit: t('common.kcal') },
    { label: t('onboarding.tdee'), value: profile.tdee, unit: t('common.kcal') },
    { label: t('onboarding.targetCalories'), value: profile.target_calories, unit: t('common.kcal') },
  ];
  const macroMetrics: MetricSpec[] = [
    { label: t('onboarding.protein'), value: profile.target_protein_g, unit: 'g' },
    { label: t('onboarding.carbs'), value: profile.target_carbs_g, unit: 'g' },
    { label: t('onboarding.fat'), value: profile.target_fat_g, unit: 'g' },
    { label: t('onboarding.water'), value: profile.target_water_ml, unit: 'ml' },
  ];

  const summaryMetrics: MetricSpec[] = analytics ? [
    { label: t('progress.weight'), value: analytics.weight_latest, unit: 'kg', digits: 1 },
    { label: t('report.weightDelta'), value: analytics.weight_delta, unit: 'kg', digits: 1, signed: true },
    { label: t('report.avgCalories'), value: analytics.avg_calories, unit: t('common.kcal') },
    { label: t('report.workouts'), value: analytics.workouts_completed },
    { label: t('report.calorieAdherence'), value: analytics.calorie_adherence_pct, unit: pct },
    { label: t('report.proteinAdherence'), value: analytics.protein_adherence_pct, unit: pct },
    { label: t('progress.energy'), value: analytics.avg_energy != null ? Math.round(analytics.avg_energy * 10) / 10 : null, unit: '/5', digits: 1 },
    { label: t('progress.sleep'), value: analytics.avg_sleep != null ? Math.round(analytics.avg_sleep * 10) / 10 : null, unit: lang === 'fa' ? 'ساعت' : 'h', digits: 1 },
  ] : [];

  const historyRow = (
    key: string,
    KindIcon: LucideIcon,
    kindLabel: string,
    title: string,
    version: number,
    createdAt: string,
  ) => (
    <li
      key={key}
      className="flex items-center gap-3 rounded-2xl border border-slate-200/60 bg-slate-50/70 px-3.5 py-3 dark:border-slate-800 dark:bg-slate-800/50"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
        <KindIcon className="size-[18px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-bold text-slate-800 dark:text-slate-100">{title}</span>
        <span className="block text-xs text-slate-400 dark:text-slate-500">{kindLabel}</span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1 text-end">
        <span className="tnum rounded-full bg-emerald-600/10 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
          {t('common.version')} {formatNumber(version, lang)}
        </span>
        <span className="tnum whitespace-nowrap text-[11px] text-slate-400 dark:text-slate-500">
          {formatDate(createdAt.slice(0, 10), lang)}
        </span>
      </span>
    </li>
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <h1 className="flex items-center gap-3 text-2xl font-extrabold tracking-tight">
            <span className="flex size-11 items-center justify-center rounded-2xl bg-gradient-brand text-white shadow-glow">
              <ClipboardList className="size-6" />
            </span>
            {t('report.title')}
          </h1>
          <p className="max-w-xl text-sm leading-relaxed text-slate-500 dark:text-slate-400">{t('report.subtitle')}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="tnum inline-flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-white px-3.5 py-2 text-xs font-semibold text-slate-600 shadow-soft dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
            <CalendarDays className="size-4 text-emerald-600 dark:text-emerald-400" />
            {formatDate(todayStr(), lang)}
          </span>
          <Button className="print:hidden" onClick={() => window.print()}>
            <Printer className="size-4" />
            {t('report.print')}
          </Button>
        </div>
      </div>

      {/* Profile & targets */}
      <SectionCard icon={Target} title={t('report.targetsTitle')}>
        <div className="space-y-5">
          <div className="space-y-3">
            <GroupLabel>{t('report.bodyTitle')}</GroupLabel>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">{bodyMetrics.map(m)}</div>
          </div>
          <div className="space-y-3">
            <GroupLabel>{t('onboarding.yourNumbers')}</GroupLabel>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">{energyMetrics.map(m)}</div>
          </div>
          <div className="space-y-3">
            <GroupLabel>{t('report.macrosTitle')}</GroupLabel>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">{macroMetrics.map(m)}</div>
          </div>
        </div>
      </SectionCard>

      {/* 14-day summary */}
      {analytics && (
        <SectionCard icon={Activity} title={t('report.summaryTitle')}>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {summaryMetrics.map(m)}
            </div>
            {analytics.plateau && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200/70 bg-amber-50 px-4 py-3 text-sm leading-relaxed text-amber-800 dark:border-amber-900/50 dark:bg-amber-900/20 dark:text-amber-200">
                <TrendingUp className="mt-0.5 size-4 shrink-0" />
                <span>{t('report.plateau')}</span>
              </div>
            )}
          </div>
        </SectionCard>
      )}

      {/* Plan history */}
      <SectionCard icon={History} title={t('report.historyTitle')}>
        {nutritionHistory.length === 0 && workoutHistory.length === 0 ? (
          <p className="py-2 text-sm text-slate-400 dark:text-slate-500">{t('dashboard.noDataYet')}</p>
        ) : (
          <ul className="space-y-2.5">
            {nutritionHistory.map((p) => historyRow(`n-${p.id}`, UtensilsCrossed, t('nutrition.title'), p.title, p.version, p.created_at))}
            {workoutHistory.map((p) => historyRow(`w-${p.id}`, Dumbbell, t('workout.title'), p.title, p.version, p.created_at))}
          </ul>
        )}
      </SectionCard>

      {/* Disclaimer */}
      <div className="flex items-start gap-2.5 rounded-2xl border border-dashed border-slate-300/80 px-4 py-3.5 dark:border-slate-700">
        <Info className="mt-0.5 size-4 shrink-0 text-slate-400" />
        <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">{t('report.disclaimer')}</p>
      </div>
    </div>
  );
}
