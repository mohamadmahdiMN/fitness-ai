import type { ImageQualityMeta } from '@/lib/types';

/**
 * FastAPI + PostgreSQL API client (the only data layer).
 * Base URL: VITE_API_URL when set; same-origin in production builds (FastAPI
 * serves the built SPA alongside /api, /uploads and the coach WebSocket);
 * http://localhost:8000 in local dev (npm run dev).
 * Auth: our own JWT issued by POST /api/v1/auth/*, stored in localStorage.
 */
const configuredApiUrl = (import.meta.env.VITE_API_URL ?? '').trim();
export const apiBaseUrl = (
  configuredApiUrl || (import.meta.env.DEV ? 'http://localhost:8000' : '')
).replace(/\/$/, '');

export const isBackendConfigured = true;

const TOKEN_KEY = 'fitai_access_token';

export function getAccessToken(): string | null {
  try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
}

export function setAccessToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch { /* private mode: stay signed out */ }
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function authHeaders(): Record<string, string> {
  const token = getAccessToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const isForm = init.body instanceof FormData;
  const res = await fetch(`${apiBaseUrl}${path}`, {
    ...init,
    headers: {
      ...(isForm ? {} : { 'Content-Type': 'application/json' }),
      ...authHeaders(),
      ...(init.headers ?? {}),
    },
  });
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const body = await res.json() as { detail?: string };
      if (body.detail) detail = body.detail;
    } catch { /* non-JSON error body */ }
    throw new ApiError(detail, res.status);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** Like apiFetch but resolves to null on 404 (profile/plans not created yet). */
export async function apiFetchOptional<T>(path: string, init: RequestInit = {}): Promise<T | null> {
  try {
    return await apiFetch<T>(path, init);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

export function absoluteUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^https?:\/\//.test(path)) return path;
  return `${apiBaseUrl}${path.startsWith('/') ? path : `/${path}`}`;
}

// --------------------------------------------------------------------- auth --
export interface AuthUser { id: string; email: string; full_name: string | null }
export interface TokenResponse { access_token: string; token_type: string; user: AuthUser }

export async function signup(email: string, password: string, fullName?: string): Promise<TokenResponse> {
  return apiFetch<TokenResponse>('/api/v1/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ email, password, full_name: fullName ?? null }),
  });
}

export async function login(email: string, password: string): Promise<TokenResponse> {
  return apiFetch<TokenResponse>('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

export async function fetchMe(): Promise<AuthUser> {
  return apiFetch<AuthUser>('/api/v1/auth/me');
}

// ------------------------------------------------------------------- health --
export interface BackendHealth {
  status: string;
  database: string;
  usda_configured: boolean;
  food_model_loaded: boolean;
  auth_disabled: boolean;
}

export async function checkBackendHealth(timeoutMs = 3000): Promise<BackendHealth | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${apiBaseUrl}/api/v1/health`, { signal: controller.signal });
    if (!res.ok) return null;
    return (await res.json()) as BackendHealth;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// --------------------------------------------------------------------- USDA --
export interface UsdaPer100 {
  name_en: string;
  calories_per_100g: number;
  protein_per_100g: number;
  carbs_per_100g: number;
  fat_per_100g: number;
  fiber_per_100g: number;
}

/** Batch USDA resolution via the backend (API key stays server-side). */
export async function resolveViaUsda(names: string[], timeoutMs = 8000): Promise<Map<string, UsdaPer100>> {
  const out = new Map<string, UsdaPer100>();
  if (names.length === 0) return out;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${apiBaseUrl}/api/v1/foods/usda/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ names }),
      signal: controller.signal,
    });
    if (!res.ok) return out;
    const rows = (await res.json()) as { query: string; found: boolean; food: UsdaPer100 | null }[];
    for (const row of rows) {
      if (row.found && row.food) out.set(row.query, row.food);
    }
  } catch {
    /* backend offline or USDA unconfigured: caller falls back to AI estimate */
  } finally {
    clearTimeout(timer);
  }
  return out;
}

// ------------------------------------------------------------------ vision --
export interface RecognitionResult {
  label: string;
  label_fa: string;
  confidence: number;
  source: 'trained_model' | 'heuristic_fallback';
  quality: ImageQualityMeta;
  usda: UsdaPer100 | null;
}

/** Trained local recognizer (Food-101+CAFSD model served by FastAPI). */
export async function recognizeFoodImage(
  blob: Blob,
  hint: string | null,
  timeoutMs = 12000,
): Promise<RecognitionResult | null> {
  const form = new FormData();
  form.append('file', blob, 'meal.jpg');
  if (hint) form.append('hint', hint);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${apiBaseUrl}/api/v1/vision/recognize`, {
      method: 'POST',
      headers: authHeaders(),
      body: form,
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as RecognitionResult;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
