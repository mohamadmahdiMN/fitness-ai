import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Sparkles, History, UtensilsCrossed, Clock } from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { useLanguageStore } from '@/store/languageStore';
import { useToastStore } from '@/store/toastStore';
import {
  getActiveNutritionPlan, getNutritionHistory, generateNutritionPlan,
} from '@/lib/services/plans';
import { saveFoodLog } from '@/lib/services/foodLogs';
import type { NutritionPlan, NutritionPlanDay, Language, MealType } from '@/lib/types';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Progress';
import { formatNumber, todayStr } from '@/utils/formatters';
import { cn } from '@/utils/cn';
import { errorMessage } from '@/lib/utils';

export function NutritionPlanPage() {
  const { t } = useTranslation();
  const { user, profile } = useAuthStore();
  const language = useLanguageStore((s) => s.language) as Language;
  const push = useToastStore((s) => s.push);

  const [plan, setPlan] = useState<NutritionPlan | null>(null);
  const [history, setHistory] = useState<NutritionPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [dayIndex, setDayIndex] = useState(0);
  const [historyOpen, setHistoryOpen] = useState(false);

  async function load() {
    if (!user) return;
    setLoading(true);
    try {
      const [p, h] = await Promise.all([getActiveNutritionPlan(user.id), getNutritionHistory(user.id)]);
      setPlan(p);
      setHistory(h);
    } catch (err) {
      push(errorMessage(err, t('errors.generic')), 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function regenerate() {
    if (!user || !profile) return;
    setGenerating(true);
    try {
      await generateNutritionPlan(profile, language);
      await load();
      push(t('common.success'));
    } catch (err) {
      push(errorMessage(err, t('errors.generic')), 'error');
    } finally {
      setGenerating(false);
    }
  }

  async function logMeal(meal: NutritionPlanDay['meals'][number]) {
    if (!user) return;
    try {
      await saveFoodLog({
        userId: user.id,
        loggedDate: todayStr(),
        mealType: meal.meal_type as MealType,
        items: [{
          name_en: meal.name_en,
          name_fa: meal.name_fa,
          grams: 0,
          serving_label: '-',
          calories: meal.calories,
          protein_g: meal.protein_g,
          carbs_g: meal.carbs_g,
          fat_g: meal.fat_g,
          confidence: 1,
          nutrition_source: 'ai_estimate',
        }],
      });
      push(t('nutrition.mealLogged'));
    } catch (err) {
      push(errorMessage(err, t('errors.generic')), 'error');
    }
  }

  if (loading) return <Skeleton className="h-96" />;

  if (!plan) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <UtensilsCrossed className="mb-4 size-12 text-slate-300" />
        <h2 className="text-lg font-bold">{t('nutrition.none')}</h2>
        <p className="mt-1 mb-6 text-sm text-slate-500">{t('nutrition.noneDesc')}</p>
        <Button loading={generating} onClick={regenerate}><Sparkles className="size-4" />{t('nutrition.generate')}</Button>
      </div>
    );
  }

  const days: NutritionPlanDay[] = plan.plan_data?.days ?? [];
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
            {t('nutrition.dailyTarget')}: {formatNumber(plan.daily_target_calories, language)} {t('common.kcal')} ·
            P {formatNumber(plan.daily_protein_g, language)}g · C {formatNumber(plan.daily_carbs_g, language)}g · F {formatNumber(plan.daily_fat_g, language)}g
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={() => setHistoryOpen(true)}><History className="size-4" />{t('nutrition.history')}</Button>
          <Button size="sm" loading={generating} onClick={regenerate}><Sparkles className="size-4" />{t('nutrition.regenerate')}</Button>
        </div>
      </div>

      {plan.adaptation_reason && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
          <span className="font-bold">{t('nutrition.adaptationBanner')} — </span>
          {plan.adaptation_reason}
        </div>
      )}

      {/* Day tabs */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {days.map((d, i) => (
          <button
            key={i}
            onClick={() => setDayIndex(i)}
            className={cn(
              'shrink-0 rounded-xl px-4 py-2 text-sm font-semibold transition-colors',
              dayIndex === i
                ? 'bg-emerald-600 text-white'
                : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
            )}
          >
            {language === 'fa' ? d.day_fa : d.day}
          </button>
        ))}
      </div>

      {day && (
        <div className="grid gap-3 sm:grid-cols-2">
          {day.meals.map((meal, i) => (
            <Card key={i} className="transition-shadow hover:shadow-md">
              <CardContent className="p-5">
                <div className="mb-2 flex items-center justify-between">
                  <Badge tone="indigo">{t(`scanner.${meal.meal_type}`)}</Badge>
                  <span className="text-xs font-bold text-slate-400">{formatNumber(meal.calories, language)} {t('common.kcal')}</span>
                </div>
                <h3 className="font-bold">{language === 'fa' ? meal.name_fa : meal.name_en}</h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {language === 'fa' ? meal.ingredients_fa : meal.ingredients_en}
                </p>
                <p className="mt-2 flex items-start gap-1.5 rounded-xl bg-slate-50 p-2.5 text-xs text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                  <Clock className="mt-0.5 size-3.5 shrink-0" />
                  {language === 'fa' ? meal.prep_tip_fa : meal.prep_tip_en}
                </p>
                <div className="mt-3 flex items-center justify-between">
                  <div className="flex gap-2 text-xs">
                    <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300">P {formatNumber(meal.protein_g, language)}g</span>
                    <span className="rounded-md bg-amber-50 px-2 py-0.5 font-semibold text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">C {formatNumber(meal.carbs_g, language)}g</span>
                    <span className="rounded-md bg-rose-50 px-2 py-0.5 font-semibold text-rose-700 dark:bg-rose-900/40 dark:text-rose-300">F {formatNumber(meal.fat_g, language)}g</span>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => logMeal(meal)}>{t('nutrition.logMeal')}</Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Modal open={historyOpen} onClose={() => setHistoryOpen(false)} title={t('nutrition.history')}>
        <div className="max-h-80 space-y-2 overflow-y-auto">
          {history.map((h) => (
            <div key={h.id} className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-sm dark:border-slate-700">
              <div>
                <span className="font-bold">v{formatNumber(h.version, language)}</span>
                {h.is_active && <Badge tone="emerald" className="ms-2">{t('common.today')}</Badge>}
                <div className="text-xs text-slate-400">{formatNumber(h.daily_target_calories, language)} {t('common.kcal')}</div>
              </div>
              {h.adaptation_reason && <Badge tone="amber">{t('nutrition.adapted')}</Badge>}
            </div>
          ))}
        </div>
      </Modal>
    </div>
  );
}
