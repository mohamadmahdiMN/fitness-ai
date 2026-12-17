import { Suspense, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  LayoutDashboard, ScanLine, UtensilsCrossed, Dumbbell, TrendingUp,
  MessageCircle, ClipboardList, Settings, LogOut, Menu, X, Zap,
} from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { LanguageSwitcher } from '@/components/ui/LanguageSwitcher';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { isLiveAI } from '@/lib/ai/provider';
import { cn } from '@/utils/cn';

const NAV = [
  { to: '/dashboard', key: 'nav.dashboard', icon: LayoutDashboard },
  { to: '/scanner', key: 'nav.scanner', icon: ScanLine },
  { to: '/nutrition', key: 'nav.nutrition', icon: UtensilsCrossed },
  { to: '/workout', key: 'nav.workout', icon: Dumbbell },
  { to: '/progress', key: 'nav.progress', icon: TrendingUp },
  { to: '/coach', key: 'nav.coach', icon: MessageCircle },
  { to: '/report', key: 'nav.report', icon: ClipboardList },
  { to: '/settings', key: 'nav.settings', icon: Settings },
];

export function AppLayout() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, signOut } = useAuthStore();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const navItems = (
    <nav className="flex flex-col gap-1">
      {NAV.map(({ to, key, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          onClick={() => setDrawerOpen(false)}
          className={({ isActive }) =>
            cn(
              'group relative flex items-center gap-3 rounded-2xl px-4 py-2.5 text-sm font-medium transition-all duration-200',
              isActive
                ? 'bg-gradient-to-r from-emerald-500/15 via-teal-500/10 to-cyan-500/10 font-bold text-emerald-700 shadow-sm dark:from-emerald-500/20 dark:text-emerald-300'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
            )
          }
        >
          {({ isActive }) => (
            <>
              <span
                className={cn(
                  'absolute inset-y-2 start-0 w-1 rounded-full bg-gradient-to-b from-emerald-500 to-teal-500 transition-all duration-300',
                  isActive ? 'opacity-100' : 'opacity-0'
                )}
              />
              <span
                className={cn(
                  'flex size-8 shrink-0 items-center justify-center rounded-xl transition-all duration-200',
                  isActive
                    ? 'bg-gradient-brand text-white shadow-glow'
                    : 'bg-slate-100 text-slate-500 group-hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:group-hover:bg-slate-700'
                )}
              >
                <Icon className="size-[18px]" />
              </span>
              {t(key)}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );

  const brand = (
    <div className="mb-7 flex items-center gap-3 px-2">
      <div className="flex size-11 items-center justify-center rounded-2xl bg-gradient-brand text-white shadow-glow">
        <Zap className="size-6" />
      </div>
      <div className="min-w-0">
        <div className="text-lg font-extrabold leading-tight tracking-tight">{t('common.appName')}</div>
        <div className="truncate text-[11px] font-medium text-slate-400 dark:text-slate-500">{t('common.tagline')}</div>
      </div>
    </div>
  );

  const userFooter = (
    <div className="mt-auto space-y-2 pt-4">
      <div className="flex items-center gap-3 rounded-2xl bg-slate-50 px-3 py-2.5 dark:bg-slate-800/70">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-gradient-brand text-sm font-bold uppercase text-white shadow-glow">
          {(user?.email?.[0] ?? 'F').toUpperCase()}
        </div>
        <div className="min-w-0 flex-1 truncate text-xs font-medium text-slate-600 dark:text-slate-300" dir="ltr">
          {user?.email}
        </div>
        <button
          onClick={async () => { await signOut(); navigate('/login'); }}
          className="shrink-0 rounded-lg p-1.5 text-rose-500 transition-colors hover:bg-rose-50 dark:hover:bg-rose-900/20"
          aria-label={t('nav.logout')}
        >
          <LogOut className="size-4 rtl:rotate-180" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="relative min-h-screen text-slate-900 dark:text-slate-100">
      {/* Decorative ambient gradients */}
      <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-32 end-[-6rem] size-96 animate-float-slow rounded-full bg-emerald-400/20 blur-3xl dark:bg-emerald-500/10" />
        <div className="absolute bottom-[-8rem] start-[-4rem] size-80 animate-float rounded-full bg-teal-300/20 blur-3xl dark:bg-cyan-500/10" />
        <div className="absolute top-1/3 start-1/3 size-64 rounded-full bg-amber-200/20 blur-3xl dark:bg-amber-500/5" />
      </div>

      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 start-0 z-30 hidden w-64 flex-col border-e border-slate-200/70 bg-white/85 p-4 backdrop-blur-xl dark:border-slate-800 dark:bg-slate-900/85 lg:flex">
        {brand}
        {navItems}
        {userFooter}
      </aside>

      {/* Mobile drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm" onClick={() => setDrawerOpen(false)} />
          <aside className="absolute inset-y-0 start-0 flex w-72 animate-[fadeUp_0.3s_ease_both] flex-col bg-white p-4 shadow-lift dark:bg-slate-900">
            <div className="flex items-start justify-between">
              <div className="flex-1">{brand}</div>
              <button onClick={() => setDrawerOpen(false)} className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800" aria-label={t('common.close')}>
                <X className="size-5" />
              </button>
            </div>
            {navItems}
            {userFooter}
          </aside>
        </div>
      )}

      {/* Main column */}
      <div className="relative flex min-h-screen flex-col lg:ps-64">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-slate-200/60 bg-white/70 px-4 py-3 backdrop-blur-xl dark:border-slate-800/70 dark:bg-slate-900/70 sm:px-6">
          <div className="flex items-center gap-2 lg:hidden">
            <button onClick={() => setDrawerOpen(true)} className="rounded-xl p-2 text-slate-500 transition-colors hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800" aria-label="menu">
              <Menu className="size-5" />
            </button>
            <span className="flex items-center gap-2 font-extrabold">
              <span className="flex size-7 items-center justify-center rounded-lg bg-gradient-brand text-white shadow-glow">
                <Zap className="size-4" />
              </span>
              {t('common.appName')}
            </span>
          </div>
          <div className="hidden items-center gap-2 text-xs font-semibold lg:flex">
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 shadow-sm ring-1 ring-inset',
                isLiveAI
                  ? 'bg-emerald-100 text-emerald-800 ring-emerald-600/20 dark:bg-emerald-900/40 dark:text-emerald-300 dark:ring-emerald-400/20'
                  : 'bg-amber-100 text-amber-800 ring-amber-600/20 dark:bg-amber-900/40 dark:text-amber-300 dark:ring-amber-400/20'
              )}
            >
              <span className="relative flex size-2">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-current opacity-60" />
                <span className="relative inline-flex size-2 rounded-full bg-current" />
              </span>
              {t(isLiveAI ? 'common.liveAI' : 'common.demoMode')}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <ThemeToggle />
          </div>
        </header>

        <main className="relative flex-1 p-4 pb-24 sm:p-6 lg:pb-8">
          <div className="mx-auto w-full max-w-6xl">
            <Suspense
              fallback={
                <div className="flex min-h-[40vh] flex-col items-center justify-center gap-4">
                  <div className="relative">
                    <div className="size-12 animate-spin rounded-full border-4 border-emerald-600/20 border-t-emerald-600" />
                    <Zap className="absolute inset-0 m-auto size-5 text-emerald-600" />
                  </div>
                  <span className="animate-pulse text-sm font-medium text-slate-400">{t('common.loading')}</span>
                </div>
              }
            >
              <div key={location.pathname} className="page-enter">
                <Outlet />
              </div>
            </Suspense>
          </div>
        </main>

        {/* Mobile bottom nav */}
        <nav className="fixed inset-x-3 bottom-3 z-30 flex items-center justify-around rounded-3xl border border-slate-200/70 bg-white/85 px-2 py-2 shadow-lift backdrop-blur-xl dark:border-slate-800 dark:bg-slate-900/85 lg:hidden">
          {NAV.slice(0, 5).map(({ to, key, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  'flex flex-col items-center gap-0.5 rounded-2xl px-2.5 py-1.5 text-[10px] font-medium transition-all duration-200',
                  isActive
                    ? 'bg-gradient-brand text-white shadow-glow dark:text-white'
                    : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                )
              }
            >
              <Icon className="size-5" />
              {t(key)}
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  );
}
