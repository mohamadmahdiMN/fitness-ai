import { useEffect, useState, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@/i18n';
import { useAuthStore } from '@/store/authStore';
import { useToastStore } from '@/store/toastStore';
import { AppLayout } from '@/components/layout/AppLayout';
import { AuthPage } from '@/pages/AuthPage';
import { OnboardingPage } from '@/pages/OnboardingPage';

// Route-level code splitting: heavy pages (charts, scanner, coach) load on demand
// instead of bloating the initial bundle.
const DashboardPage = lazy(() => import('@/pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const ScannerPage = lazy(() => import('@/pages/ScannerPage').then((m) => ({ default: m.ScannerPage })));
const NutritionPlanPage = lazy(() => import('@/pages/NutritionPlanPage').then((m) => ({ default: m.NutritionPlanPage })));
const WorkoutPlanPage = lazy(() => import('@/pages/WorkoutPlanPage').then((m) => ({ default: m.WorkoutPlanPage })));
const ProgressPage = lazy(() => import('@/pages/ProgressPage').then((m) => ({ default: m.ProgressPage })));
const CoachPage = lazy(() => import('@/pages/CoachPage').then((m) => ({ default: m.CoachPage })));
const ReportPage = lazy(() => import('@/pages/ReportPage').then((m) => ({ default: m.ReportPage })));
const SettingsPage = lazy(() => import('@/pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
import { cn } from '@/utils/cn';

const queryClient = new QueryClient();

function Protected({ children }: { children: React.ReactNode }) {
  const { user, initialized } = useAuthStore();
  if (!initialized) return null;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function OnboardingGuard({ children }: { children: React.ReactNode }) {
  const { profile, initialized } = useAuthStore();
  if (!initialized) return null;
  if (profile && profile.onboarding_completed === false) return <Navigate to="/onboarding" replace />;
  return <>{children}</>;
}

function Toasts() {
  const { toasts, dismiss } = useToastStore();
  return (
    <div className="fixed bottom-20 end-4 z-50 space-y-2 lg:bottom-6">
      {toasts.map((tst) => (
        <div
          key={tst.id}
          onClick={() => dismiss(tst.id)}
          className={cn(
            'cursor-pointer rounded-xl px-4 py-3 text-sm font-medium shadow-lg transition-all',
            tst.kind === 'success' && 'bg-emerald-600 text-white',
            tst.kind === 'error' && 'bg-rose-600 text-white',
            tst.kind === 'info' && 'bg-slate-800 text-white'
          )}
        >
          {tst.message}
        </div>
      ))}
    </div>
  );
}

function App() {
  const initialize = useAuthStore((s) => s.initialize);
  const initialized = useAuthStore((s) => s.initialized);
  const user = useAuthStore((s) => s.user);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    void initialize().then(() => setReady(true));
  }, [initialize]);

  if (!ready || !initialized) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="size-8 animate-spin rounded-full border-4 border-emerald-600 border-t-transparent" />
      </div>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<AuthPage mode="login" />} />
          <Route path="/signup" element={<AuthPage mode="signup" />} />
          <Route path="/onboarding" element={<Protected><OnboardingPage /></Protected>} />
          <Route path="/" element={<Navigate to={user ? '/dashboard' : '/login'} replace />} />
          <Route element={<Protected><OnboardingGuard><AppLayout /></OnboardingGuard></Protected>}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/scanner" element={<ScannerPage />} />
            <Route path="/nutrition" element={<NutritionPlanPage />} />
            <Route path="/workout" element={<WorkoutPlanPage />} />
            <Route path="/progress" element={<ProgressPage />} />
            <Route path="/coach" element={<CoachPage />} />
            <Route path="/report" element={<ReportPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <Toasts />
      </BrowserRouter>
    </QueryClientProvider>
  );
}

export default App;
