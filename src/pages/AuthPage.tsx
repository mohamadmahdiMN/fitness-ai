import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Zap, ScanLine, TrendingUp, MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Card, CardContent } from '@/components/ui/Card';
import { LanguageSwitcher } from '@/components/ui/LanguageSwitcher';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { errorMessage } from '@/lib/utils';
import { useAuthStore } from '@/store/authStore';

export function AuthPage({ mode }: { mode: 'login' | 'signup' }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const refreshProfile = useAuthStore((s) => s.refreshProfile);
  const signIn = useAuthStore((s) => s.signIn);
  const signUp = useAuthStore((s) => s.signUp);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isSignup = mode === 'signup';

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError(t('auth.invalidEmail'));
    if (password.length < 8) return setError(t('auth.weakPassword'));
    if (isSignup && password !== confirm) return setError(t('auth.passwordMismatch'));

    setLoading(true);
    try {
      if (isSignup) {
        await signUp(email, password);
        await refreshProfile();
        navigate('/onboarding');
      } else {
        await signIn(email, password);
        await refreshProfile();
        navigate('/dashboard');
      }
    } catch (err) {
      const raw = errorMessage(err, t('errors.generic'));
      const msg = raw.includes('already registered')
        ? t('auth.emailInUse')
        : raw.includes('Invalid login')
          ? t('auth.invalidCredentials')
          : raw;
      setError(msg);
    } finally {
      setLoading(false);
    }
  }

  function fillDemo() {
    setEmail('demo@fitai.local');
    setPassword('FitAI-Demo-2026!x');
  }

  return (
    <div className="flex min-h-screen">
      {/* Left feature panel */}
      <div className="relative hidden w-1/2 flex-col justify-center overflow-hidden bg-gradient-hero bg-[length:180%_180%] p-12 text-white animate-gradient-pan lg:flex">
        <div aria-hidden className="pointer-events-none absolute -top-24 -start-24 size-96 animate-float-slow rounded-full bg-white/10 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-36 -end-20 size-[28rem] animate-float rounded-full bg-teal-300/25 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_80%_10%,rgb(255_255_255/0.16),transparent_50%)]" />
        <div className="relative">
          <div className="mb-10 flex items-center gap-3">
            <div className="flex size-12 items-center justify-center rounded-2xl bg-white/15 shadow-lift backdrop-blur">
              <Zap className="size-7" />
            </div>
            <span className="text-3xl font-extrabold tracking-tight">{t('common.appName')}</span>
          </div>
          <p className="mb-12 max-w-md text-2xl font-bold leading-snug text-emerald-50">{t('common.tagline')}</p>
          <div className="space-y-4">
            {[
              { icon: ScanLine, title: t('auth.featureScanner'), desc: t('auth.featureScannerDesc') },
              { icon: TrendingUp, title: t('auth.featurePlans'), desc: t('auth.featurePlansDesc') },
              { icon: MessageCircle, title: t('auth.featureCoach'), desc: t('auth.featureCoachDesc') },
            ].map(({ icon: Icon, title, desc }, i) => (
              <div
                key={title}
                className="flex items-start gap-4 rounded-3xl border border-white/15 bg-white/10 p-4 backdrop-blur transition-colors hover:bg-white/15"
              >
                <div className="flex size-11 shrink-0 animate-float items-center justify-center rounded-2xl bg-white/20 shadow-lift" style={{ animationDelay: `${i * 900}ms` }}>
                  <Icon className="size-5" />
                </div>
                <div>
                  <div className="font-bold">{title}</div>
                  <div className="mt-0.5 text-sm leading-relaxed text-emerald-50/85">{desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Right form panel */}
      <div className="flex w-full flex-col items-center justify-center p-6 lg:w-1/2">
        <div className="absolute-end-4 absolute-top-4 flex items-center gap-2">
          <LanguageSwitcher />
          <ThemeToggle />
        </div>
        <Card className="w-full max-w-md animate-pop-in shadow-lift">
          <CardContent className="p-8">
            <div className="mb-6 flex items-center gap-3 lg:hidden">
              <div className="flex size-11 items-center justify-center rounded-2xl bg-gradient-brand text-white shadow-glow">
                <Zap className="size-6" />
              </div>
              <span className="text-2xl font-extrabold">{t('common.appName')}</span>
            </div>
            <h1 className="mb-1 text-2xl font-extrabold">{isSignup ? t('auth.createAccount') : t('auth.welcomeBack')}</h1>
            <form onSubmit={submit} className="mt-6 space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">{t('auth.email')}</label>
                <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} dir="ltr" autoComplete="email" />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">{t('auth.password')}</label>
                <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} dir="ltr" autoComplete={isSignup ? 'new-password' : 'current-password'} />
              </div>
              {isSignup && (
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">{t('auth.confirmPassword')}</label>
                  <Input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} dir="ltr" autoComplete="new-password" />
                </div>
              )}
              {error && (
                <div className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:bg-rose-900/30 dark:text-rose-300">
                  {error}
                </div>
              )}
              <Button type="submit" size="lg" className="w-full" loading={loading}>
                {isSignup ? t('auth.signup') : t('auth.login')}
              </Button>
            </form>

            {!isSignup && (
              <button
                onClick={fillDemo}
                className="mt-3 w-full rounded-xl border border-dashed border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-500 transition-colors hover:border-emerald-400 hover:text-emerald-600 dark:border-slate-700 dark:text-slate-400"
              >
                {t('auth.fillDemo')}
              </button>
            )}

            <p className="mt-6 text-center text-sm text-slate-500 dark:text-slate-400">
              {isSignup ? t('auth.haveAccount') : t('auth.noAccount')}{' '}
              <Link to={isSignup ? '/login' : '/signup'} className="font-semibold text-emerald-600 hover:underline dark:text-emerald-400">
                {isSignup ? t('auth.login') : t('auth.signup')}
              </Link>
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
