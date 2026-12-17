import { create } from 'zustand';
import { apiFetchOptional, fetchMe, getAccessToken, login, setAccessToken, signup as apiSignup } from '@/lib/api/client';
import type { Profile } from '@/lib/types';

interface AuthStore {
  user: { id: string; email: string | null } | null;
  profile: Profile | null;
  initialized: boolean;
  initialize: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<{ email: string }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

async function loadProfile(): Promise<Profile | null> {
  return apiFetchOptional<Profile>('/api/v1/profiles/me');
}

export const useAuthStore = create<AuthStore>((set) => ({
  user: null,
  profile: null,
  initialized: false,
  initialize: async () => {
    if (getAccessToken()) {
      try {
        const me = await fetchMe();
        set({ user: { id: me.id, email: me.email }, profile: await loadProfile() });
      } catch {
        setAccessToken(null);
        set({ user: null, profile: null });
      }
    }
    set({ initialized: true });
  },
  signIn: async (email, password) => {
    const res = await login(email, password);
    setAccessToken(res.access_token);
    set({ user: { id: res.user.id, email: res.user.email }, profile: await loadProfile() });
  },
  signUp: async (email, password) => {
    const res = await apiSignup(email, password);
    setAccessToken(res.access_token);
    set({ user: { id: res.user.id, email: res.user.email }, profile: null });
    return { email: res.user.email };
  },
  signOut: async () => {
    setAccessToken(null);
    set({ user: null, profile: null });
  },
  refreshProfile: async () => {
    const { user } = useAuthStore.getState();
    if (!user) return;
    set({ profile: await loadProfile() });
  },
}));
