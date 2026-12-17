import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Flame, Droplets, Activity, Beef, HeartPulse, Sparkles, type LucideIcon } from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { upsertProfile } from '@/lib/services/plans';
import { generateNutritionPlan, generateWorkoutPlan } from '@/lib/services/plans';
import { computeAllMetrics, bmiCategory } from '@/lib/nutrition/calculator';
import type { Profile, ProfileInput, Gender, ActivityLevel, FitnessGoal, DietaryPreference, WorkoutLocation, Language } from '@/lib/types';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Input';
import { Card, CardContent } from '@/components/ui/Card';
import { useToastStore } from '@/store/toastStore';
import { useLanguageStore } from '@/store/languageStore';
import { formatNumber } from '@/utils/formatters';
import { cn } from '@/utils/cn';
import { errorMessage } from '@/lib/utils';

const ACTIVITIES: ActivityLevel[] = ['sedentary', 'light', 'moderate', 'active', 'very_active'];
const GOALS: FitnessGoal[] = ['weight_loss', 'muscle_gain', 'maintenance', 'recomposition', 'endurance'];
const DIETS: DietaryPreference[] = ['standard', 'vegetarian', 'vegan', 'keto', 'mediterranean', 'high_protein', 'halal_iranian'];
const LOCATIONS: WorkoutLocation[] = ['gym', 'home', 'minimal_equipment'];
const CONDITIONS = ['diabetes', 'hypertension', 'thyroid', 'pcos', 'heart', 'none'] as const;
const CONDITION_LABEL: Record<string, string> = {
  diabetes: 'condDiabetes',
  hypertension: 'condHypertension',
  thyroid: 'condThyroid',
  pcos: 'condPcos',
  heart: 'condHeart',
  none: 'condNone',
};

export function OnboardingPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, profile, refreshProfile } = useAuthStore();
  const language = useLanguageStore((s) => s.language);
  const push = useToastStore((s) => s.push);

  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<ProfileInput>({
    age: profile?.age ?? 28,
    gender: profile?.gender ?? 'male',
    height_cm: profile?.height_cm ?? 175,
    current_weight_kg: profile?.current_weight_kg ?? 80,
    target_weight_kg: profile?.target_weight_kg ?? 70,
    activity_level: profile?.activity_level ?? 'moderate',
    fitness_goal: profile?.fitness_goal ?? 'weight_loss',
    dietary_preference: profile?.dietary_preference ?? 'halal_iranian',
    allergies: profile?.allergies ?? [],
    medical_conditions: profile?.medical_conditions ?? [],
    workout_location: profile?.workout_location ?? 'home',
    workout_days_per_week: profile?.workout_days_per_week ?? 4,
  });
  const [allergyInput, setAllergyInput] = useState('');
  const [computed, setComputed] = useState<ReturnType<typeof computeAllMetrics> | null>(null);
  const [generating, setGenerating] = useState(false);

  const metrics = computed ?? computeAllMetrics(form);
  const steps = ['onboarding.biometrics', 'onboarding.goal', 'onboarding.preferences', 'onboarding.results'];

  function set<K extends keyof ProfileInput>(key: K, value: ProfileInput[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function addAllergy() {
    const v = allergyInput.trim();
    if (v && !form.allergies.includes(v)) set('allergies', [...form.allergies, v]);
    setAllergyInput('');
  }

  async function finish(calculateOnly: boolean) {
    if (!user) return;
    setSaving(true);
    try {
      await upsertProfile(user.id, form);
      await refreshProfile();
      if (calculateOnly) {
        setComputed(computeAllMetrics(form));
        setStep(3);
      }
    } catch (err) {
      push(errorMessage(err, t('errors.generic')), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function generatePlans() {
    if (!user) return;
    setGenerating(true);
    try {
      const lang = language as Language;
      const profileData: Profile = { ...form, user_id: user.id, onboarding_completed: true, ...metrics };
      await generateNutritionPlan(profileData, lang);
      await generateWorkoutPlan(profileData, lang);
      push(t('common.success'));
      navigate('/dashboard');
    } catch (err) {
      push(errorMessage(err, t('errors.generic')), 'error');
    } finally {
      setGenerating(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 py-8 dark:bg-slate-950">
      <div className="mx-auto max-w-2xl px-4">
        {/* Progress bar */}
        <div className="mb-8">
          <div className="mb-2 flex items-center justify-between text-sm">
            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
              {t('onboarding.step')} {formatNumber(step + 1, language)} {t('common.of')} {formatNumber(4, language)}
            </span>
            <span className="text-slate-500 dark:text-slate-400">{t(steps[step])}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-emerald-600 transition-all duration-500"
              style={{ width: `${((step + 1) / 4) * 100}%` }}
            />
          </div>
        </div>

        <Card>
          <CardContent className="p-6 sm:p-8">
            {step === 0 && (
              <div className="space-y-5">
                <h2 className="text-xl font-bold">{t('onboarding.biometrics')}</h2>
                <div className="grid grid-cols-2 gap-4">
                  <Field label={t('onboarding.age')}>
                    <Input type="number" min={13} max={90} value={form.age} onChange={(e) => set('age', +e.target.value)} />
                  </Field>
                  <Field label={t('onboarding.gender')}>
                    <Select value={form.gender} onChange={(e) => set('gender', e.target.value as Gender)}>
                      <option value="male">{t('onboarding.male')}</option>
                      <option value="female">{t('onboarding.female')}</option>
                      <option value="other">{t('onboarding.other')}</option>
                    </Select>
                  </Field>
                  <Field label={t('onboarding.height')}>
                    <Input type="number" min={120} max={230} value={form.height_cm} onChange={(e) => set('height_cm', +e.target.value)} />
                  </Field>
                  <Field label={t('onboarding.currentWeight')}>
                    <Input type="number" min={35} max={250} step={0.1} value={form.current_weight_kg} onChange={(e) => set('current_weight_kg', +e.target.value)} />
                  </Field>
                  <Field label={t('onboarding.targetWeight')}>
                    <Input type="number" min={35} max={250} step={0.1} value={form.target_weight_kg} onChange={(e) => set('target_weight_kg', +e.target.value)} />
                  </Field>
                </div>
              </div>
            )}

            {step === 1 && (
              <div className="space-y-6">
                <h2 className="text-xl font-bold">{t('onboarding.goal')}</h2>
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700 dark:text-slate-300">{t('onboarding.activityLevel')}</label>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {ACTIVITIES.map((a) => (
                      <OptionCard
                        key={a}
                        selected={form.activity_level === a}
                        onClick={() => set('activity_level', a)}
                        title={t(`onboarding.${a}`)}
                        desc={t(`onboarding.${a}Desc`)}
                      />
                    ))}
                  </div>
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700 dark:text-slate-300">{t('onboarding.fitnessGoal')}</label>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {GOALS.map((g) => (
                      <OptionCard
                        key={g}
                        selected={form.fitness_goal === g}
                        onClick={() => set('fitness_goal', g)}
                        title={t(`onboarding.${g}`)}
                        desc={t(`onboarding.${g}Desc`)}
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-6">
                <h2 className="text-xl font-bold">{t('onboarding.preferences')}</h2>
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700 dark:text-slate-300">{t('onboarding.dietaryPreference')}</label>
                  <div className="flex flex-wrap gap-2">
                    {DIETS.map((d) => (
                      <button
                        key={d}
                        onClick={() => set('dietary_preference', d)}
                        className={cn(
                          'rounded-full border px-4 py-2 text-sm font-medium transition-colors',
                          form.dietary_preference === d
                            ? 'border-emerald-600 bg-emerald-600 text-white'
                            : 'border-slate-300 text-slate-600 hover:border-emerald-400 dark:border-slate-700 dark:text-slate-300'
                        )}
                      >
                        {t(`onboarding.${d}`)}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700 dark:text-slate-300">{t('onboarding.allergies')}</label>
                  <div className="flex gap-2">
                    <Input value={allergyInput} onChange={(e) => setAllergyInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addAllergy())} placeholder={t('onboarding.allergiesHint')} />
                    <Button type="button" variant="secondary" onClick={addAllergy}>{t('common.add')}</Button>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {form.allergies.map((a) => (
                      <span key={a} className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-3 py-1 text-xs text-rose-700 dark:bg-rose-900/40 dark:text-rose-300">
                        {a}
                        <button onClick={() => set('allergies', form.allergies.filter((x) => x !== a))} className="hover:text-rose-900">×</button>
                      </span>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700 dark:text-slate-300">{t('onboarding.medicalConditions')}</label>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {CONDITIONS.map((c) => (
                      <label key={c} className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700">
                        <input
                          type="checkbox"
                          checked={form.medical_conditions.includes(c)}
                          onChange={(e) => set('medical_conditions', e.target.checked ? [...form.medical_conditions, c] : form.medical_conditions.filter((x) => x !== c))}
                          className="accent-emerald-600"
                        />
                        {t(`onboarding.${CONDITION_LABEL[c] ?? c}`)}
                      </label>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700 dark:text-slate-300">{t('onboarding.workoutLocation')}</label>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {LOCATIONS.map((l) => (
                      <OptionCard key={l} selected={form.workout_location === l} onClick={() => set('workout_location', l)} title={t(`onboarding.${l}`)} />
                    ))}
                  </div>
                </div>
                <div>
                  <label className="mb-2 flex items-center justify-between text-sm font-medium text-slate-700 dark:text-slate-300">
                    <span>{t('onboarding.daysPerWeek')}</span>
                    <span className="font-bold text-emerald-600">{formatNumber(form.workout_days_per_week, language)}</span>
                  </label>
                  <input
                    type="range"
                    min={2}
                    max={7}
                    value={form.workout_days_per_week}
                    onChange={(e) => set('workout_days_per_week', +e.target.value)}
                    className="w-full accent-emerald-600"
                  />
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-6">
                <div className="flex items-center gap-2">
                  <Sparkles className="size-6 text-emerald-600" />
                  <h2 className="text-xl font-bold">{t('onboarding.yourNumbers')}</h2>
                </div>
                <p className="text-sm text-slate-500 dark:text-slate-400">{t('onboarding.explanation')}</p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <ResultCard icon={Activity} label={t('onboarding.bmi')} value={formatNumber(metrics.bmi, language, 1)} sub={bmiCategory(metrics.bmi, language)} />
                  <ResultCard icon={HeartPulse} label={t('onboarding.bmr')} value={formatNumber(metrics.bmr, language)} sub="kcal" />
                  <ResultCard icon={Flame} label={t('onboarding.tdee')} value={formatNumber(metrics.tdee, language)} sub="kcal" />
                  <ResultCard icon={Flame} label={t('onboarding.targetCalories')} value={formatNumber(metrics.target_calories, language)} sub="kcal" highlight />
                  <ResultCard icon={Droplets} label={t('onboarding.water')} value={formatNumber(metrics.target_water_ml, language)} sub="ml" />
                  <ResultCard icon={Beef} label={t('onboarding.protein')} value={formatNumber(metrics.target_protein_g, language)} sub="g" />
                </div>
              </div>
            )}

            {/* Navigation */}
            <div className="mt-8 flex items-center justify-between">
              <Button variant="ghost" onClick={() => (step === 0 ? navigate('/dashboard') : setStep(step - 1))}>
                {step === 0 ? t('onboarding.skipForNow') : t('common.back')}
              </Button>
              {step < 2 && <Button onClick={() => setStep(step + 1)}>{t('common.next')}</Button>}
              {step === 2 && <Button loading={saving} onClick={() => finish(true)}>{t('onboarding.calculate')}</Button>}
              {step === 3 && (
                <Button loading={generating} onClick={generatePlans} size="lg">
                  {t('onboarding.generatePlans')}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">{label}</label>
      {children}
    </div>
  );
}

function OptionCard({ selected, onClick, title, desc }: { selected: boolean; onClick: () => void; title: string; desc?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'rounded-xl border p-3 text-start transition-all',
        selected
          ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-900/20'
          : 'border-slate-200 hover:border-emerald-300 dark:border-slate-700'
      )}
    >
      <div className={cn('text-sm font-semibold', selected ? 'text-emerald-700 dark:text-emerald-300' : '')}>{title}</div>
      {desc && <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{desc}</div>}
    </button>
  );
}

function ResultCard({ icon: Icon, label, value, sub, highlight }: { icon: LucideIcon; label: string; value: string; sub: string; highlight?: boolean }) {
  return (
    <div className={cn(
      'animate-[fadeIn_0.5s_ease] rounded-2xl border p-4 text-center',
      highlight
        ? 'border-emerald-300 bg-emerald-50 dark:border-emerald-700 dark:bg-emerald-900/20'
        : 'border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800/50'
    )}>
      <Icon className={cn('mx-auto mb-1 size-5', highlight ? 'text-emerald-600' : 'text-slate-400')} />
      <div className="text-xs text-slate-500 dark:text-slate-400">{label}</div>
      <div className="text-xl font-extrabold text-slate-900 dark:text-white">{value}</div>
      <div className="text-xs text-slate-400">{sub}</div>
    </div>
  );
}
