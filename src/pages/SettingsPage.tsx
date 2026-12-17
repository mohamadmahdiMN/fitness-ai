import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { Zap, Database, ScanLine, LogOut, Cpu, type LucideIcon } from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { useToastStore } from '@/store/toastStore';
import { isLiveAI, geminiModel } from '@/lib/ai/provider';
import { checkBackendHealth, type BackendHealth } from '@/lib/api/client';
import { upsertProfile } from '@/lib/services/plans';
import type { ProfileInput, Gender, ActivityLevel, FitnessGoal, DietaryPreference, WorkoutLocation } from '@/lib/types';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Input';
import { LanguageSwitcher } from '@/components/ui/LanguageSwitcher';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { cn } from '@/utils/cn';
import { errorMessage } from '@/lib/utils';

export function SettingsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, profile, refreshProfile, signOut } = useAuthStore();
  const push = useToastStore((s) => s.push);
  const [tab, setTab] = useState<'profile' | 'appearance' | 'ai'>('profile');
  const [saving, setSaving] = useState(false);
  const [backend, setBackend] = useState<BackendHealth | null>(null);

  useEffect(() => {
    if (tab !== 'ai') return;
    let cancelled = false;
    void checkBackendHealth().then((h) => { if (!cancelled) setBackend(h); });
    return () => { cancelled = true; };
  }, [tab]);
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

  useEffect(() => {
    if (profile) {
      setForm({
        age: profile.age,
        gender: profile.gender,
        height_cm: profile.height_cm,
        current_weight_kg: profile.current_weight_kg,
        target_weight_kg: profile.target_weight_kg,
        activity_level: profile.activity_level,
        fitness_goal: profile.fitness_goal,
        dietary_preference: profile.dietary_preference,
        allergies: profile.allergies,
        medical_conditions: profile.medical_conditions,
        workout_location: profile.workout_location,
        workout_days_per_week: profile.workout_days_per_week,
      });
    }
  }, [profile?.user_id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    if (!user) return;
    setSaving(true);
    try {
      await upsertProfile(user.id, form);
      await refreshProfile();
      push(t('settings.profileSaved'));
    } catch (err) {
      push(errorMessage(err, t('errors.generic')), 'error');
    } finally {
      setSaving(false);
    }
  }

  const tabs = [
    { id: 'profile' as const, label: t('settings.tabProfile') },
    { id: 'appearance' as const, label: t('settings.tabAppearance') },
    { id: 'ai' as const, label: t('settings.tabAI') },
  ];

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-2xl font-extrabold">{t('settings.title')}</h1>

      <div className="flex gap-1.5 overflow-x-auto">
        {tabs.map((tb) => (
          <button
            key={tb.id}
            onClick={() => setTab(tb.id)}
            className={cn(
              'shrink-0 rounded-xl px-4 py-2 text-sm font-semibold transition-colors',
              tab === tb.id ? 'bg-emerald-600 text-white' : 'bg-white text-slate-600 dark:bg-slate-900 dark:text-slate-300'
            )}
          >
            {tb.label}
          </button>
        ))}
      </div>

      {tab === 'profile' && (
        <Card>
          <CardContent className="grid gap-4 p-6 sm:grid-cols-2">
            <F label={t('onboarding.age')}><Input type="number" value={form.age} onChange={(e) => setForm({ ...form, age: +e.target.value })} /></F>
            <F label={t('onboarding.gender')}>
              <Select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value as Gender })}>
                <option value="male">{t('onboarding.male')}</option>
                <option value="female">{t('onboarding.female')}</option>
                <option value="other">{t('onboarding.other')}</option>
              </Select>
            </F>
            <F label={t('onboarding.height')}><Input type="number" value={form.height_cm} onChange={(e) => setForm({ ...form, height_cm: +e.target.value })} /></F>
            <F label={t('onboarding.currentWeight')}><Input type="number" step={0.1} value={form.current_weight_kg} onChange={(e) => setForm({ ...form, current_weight_kg: +e.target.value })} /></F>
            <F label={t('onboarding.targetWeight')}><Input type="number" step={0.1} value={form.target_weight_kg} onChange={(e) => setForm({ ...form, target_weight_kg: +e.target.value })} /></F>
            <F label={t('onboarding.activityLevel')}>
              <Select value={form.activity_level} onChange={(e) => setForm({ ...form, activity_level: e.target.value as ActivityLevel })}>
                {(['sedentary','light','moderate','active','very_active'] as const).map((a) => <option key={a} value={a}>{t(`onboarding.${a}`)}</option>)}
              </Select>
            </F>
            <F label={t('onboarding.fitnessGoal')}>
              <Select value={form.fitness_goal} onChange={(e) => setForm({ ...form, fitness_goal: e.target.value as FitnessGoal })}>
                {(['weight_loss','muscle_gain','maintenance','recomposition','endurance'] as const).map((g) => <option key={g} value={g}>{t(`onboarding.${g}`)}</option>)}
              </Select>
            </F>
            <F label={t('onboarding.dietaryPreference')}>
              <Select value={form.dietary_preference} onChange={(e) => setForm({ ...form, dietary_preference: e.target.value as DietaryPreference })}>
                {(['standard','vegetarian','vegan','keto','mediterranean','high_protein','halal_iranian'] as const).map((d) => <option key={d} value={d}>{t(`onboarding.${d}`)}</option>)}
              </Select>
            </F>
            <F label={t('onboarding.workoutLocation')}>
              <Select value={form.workout_location} onChange={(e) => setForm({ ...form, workout_location: e.target.value as WorkoutLocation })}>
                {(['gym','home','minimal_equipment'] as const).map((l) => <option key={l} value={l}>{t(`onboarding.${l}`)}</option>)}
              </Select>
            </F>
            <F label={t('onboarding.daysPerWeek')}>
              <Input type="number" min={2} max={7} value={form.workout_days_per_week} onChange={(e) => setForm({ ...form, workout_days_per_week: +e.target.value })} />
            </F>
            <div className="sm:col-span-2">
              <Button loading={saving} onClick={save}>{t('common.save')}</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {tab === 'appearance' && (
        <Card>
          <CardContent className="space-y-6 p-6">
            <div className="flex items-center justify-between">
              <span className="font-medium">{t('settings.language')}</span>
              <LanguageSwitcher />
            </div>
            <div className="flex items-center justify-between">
              <span className="font-medium">{t('settings.theme')}</span>
              <ThemeToggle />
            </div>
          </CardContent>
        </Card>
      )}

      {tab === 'ai' && (
        <Card>
          <CardContent className="space-y-4 p-6">
            <StatusRow
              icon={Zap}
              label={t('settings.aiMode')}
              value={t(isLiveAI ? 'settings.aiLive' : 'settings.aiMock')}
              tone={isLiveAI ? 'emerald' : 'amber'}
            />
            <StatusRow
              icon={Cpu}
              label={t('settings.aiModel')}
              value={isLiveAI ? geminiModel : 'mock-v1'}
              tone="slate"
            />
            <StatusRow
              icon={Database}
              label={t('settings.backend')}
              value={t(backend ? 'settings.backendConnected' : 'settings.backendOffline')}
              tone={backend ? 'emerald' : 'slate'}
            />
            <StatusRow
              icon={Database}
              label={t('settings.usda')}
              value={t(backend?.usda_configured ? 'settings.usdaOn' : 'settings.usdaOff')}
              tone={backend?.usda_configured ? 'emerald' : 'slate'}
            />
            <StatusRow
              icon={ScanLine}
              label={t('settings.recognizer')}
              value={t(backend?.food_model_loaded ? 'settings.recognizerTrained' : 'settings.recognizerHeuristic')}
              tone={backend?.food_model_loaded ? 'emerald' : 'amber'}
            />
            <StatusRow icon={ScanLine} label={t('settings.opencv')} value={t('settings.active')} tone="emerald" />
            <p className="rounded-xl bg-slate-50 p-4 text-xs leading-relaxed text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
              {t('settings.aiNote')}
            </p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="p-6">
          <Button
            variant="danger"
            onClick={async () => { await signOut(); navigate('/login'); }}
          >
            <LogOut className="size-4 rtl:rotate-180" />
            {t('nav.logout')}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

function F({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-1.5 block text-xs font-medium text-slate-500 dark:text-slate-400">{label}</label>
      {children}
    </div>
  );
}

function StatusRow({ icon: Icon, label, value, tone }: { icon: LucideIcon; label: string; value: string; tone: 'amber' | 'slate' | 'emerald' }) {
  const tones = {
    amber: 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20',
    slate: 'text-slate-500 bg-slate-50 dark:bg-slate-800/60',
    emerald: 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/20',
  };
  return (
    <div className="flex items-center justify-between rounded-xl border border-slate-200 p-4 dark:border-slate-700">
      <span className="flex items-center gap-2 text-sm font-medium">
        <Icon className="size-4 text-slate-400" />
        {label}
      </span>
      <span className={cn('rounded-full px-3 py-1 text-xs font-bold', tones[tone])}>{value}</span>
    </div>
  );
}
