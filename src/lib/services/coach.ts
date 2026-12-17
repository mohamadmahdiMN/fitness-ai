import { apiFetch } from '@/lib/api/client';
import { getAIProvider, mockAI } from '@/lib/ai/provider';
import { streamCoachViaSocket } from '@/lib/realtime/coachSocket';
import type { ChatSession, ChatMessage, Language, Profile } from '@/lib/types';

/** Chat persistence over FastAPI/PostgreSQL; replies stream via WebSocket
 * (backend) with Gemini/mock fallback — see streamCoachReply.
 * Persistence is best-effort: a chat can always be answered even if the
 * backend is unreachable (ephemeral local session + offline mock coach). */

export async function getSessions(_userId: string): Promise<ChatSession[]> {
  return apiFetch<ChatSession[]>('/api/v1/chat/sessions');
}

export async function createSession(_userId: string, language: Language, title: string): Promise<ChatSession> {
  return apiFetch<ChatSession>('/api/v1/chat/sessions', {
    method: 'POST',
    body: JSON.stringify({ title, language }),
  });
}

export async function deleteSession(_userId: string, sessionId: string): Promise<void> {
  await apiFetch(`/api/v1/chat/sessions/${sessionId}`, { method: 'DELETE' });
}

export async function getMessages(sessionId: string): Promise<ChatMessage[]> {
  return apiFetch<ChatMessage[]>(`/api/v1/chat/sessions/${sessionId}/messages`);
}

export async function saveMessage(sessionId: string, role: 'user' | 'assistant', content: string): Promise<void> {
  await apiFetch(`/api/v1/chat/sessions/${sessionId}/messages`, {
    method: 'POST',
    body: JSON.stringify({ role, content }),
  });
}

export function quickPrompts(language: Language, remaining: number | null): string[] {
  const rem = remaining ?? 0;
  if (language === 'fa') {
    return [
      `برای شام ایرانی پرپروتئین متناسب با ${rem.toLocaleString('fa-IR')} کالری باقی‌مانده امروز چه پیشنهادی داری؟`,
      'چطور می‌توانم پروتئین بیشتری در رژیم ایرانی بگنجانم؟',
      'یک میان‌وعده سالم با کمتر از ۲۰۰ کیلوکالری پیشنهاد بده.',
      'امروز انگیزه تمرین ندارم، چه کنم؟',
    ];
  }
  return [
    `What high-protein Persian dinner fits my remaining ${rem.toLocaleString('en-US')} kcal today?`,
    'How can I add more protein to my Iranian diet?',
    'Suggest a healthy snack under 200 kcal.',
    "I don't feel motivated to train today — what should I do?",
  ];
}

const FIRST_TOKEN_TIMEOUT_MS = 12_000;
const IDLE_TIMEOUT_MS = 30_000;
const TIMEOUT = Symbol('coach-stream-timeout');

/** Consume an async token stream with a first-token deadline (so a hanging
 * network/provider fails over fast) and an idle deadline between tokens. */
async function collectStream(
  stream: AsyncGenerator<string>,
  onToken: (token: string) => void,
): Promise<string> {
  let full = '';
  let first = true;
  try {
    for (;;) {
      const timeoutMs = first ? FIRST_TOKEN_TIMEOUT_MS : IDLE_TIMEOUT_MS;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timedOut = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(TIMEOUT), timeoutMs);
      });
      let step: IteratorResult<string>;
      try {
        step = await Promise.race([stream.next(), timedOut]);
      } finally {
        if (timer) clearTimeout(timer);
      }
      if (step.done) break;
      first = false;
      full += step.value;
      onToken(step.value);
    }
  } catch (error) {
    try { await stream.return?.(undefined); } catch { /* already closed */ }
    throw error;
  }
  return full;
}

export async function streamCoachReply(params: {
  profile: Profile | null;
  language: Language;
  history: { role: string; content: string }[];
  todayCalories: number | null;
  userName?: string;
  onToken: (token: string) => void;
}): Promise<string> {
  const { profile, language, history, todayCalories, userName, onToken } = params;
  const remaining = profile ? Math.max(0, profile.target_calories - (todayCalories ?? 0)) : null;
  const goalLabel = profile?.fitness_goal?.replace(/_/g, ' ') ?? 'fitness';
  const goalLabelFa: Record<string, string> = {
    weight_loss: 'کاهش وزن',
    muscle_gain: 'عضله‌سازی',
    maintenance: 'حفظ وزن',
    recomposition: 'ری‌کامپوزیشن',
    endurance: 'استقامت',
  };

  const context = {
    name: userName ?? '',
    language,
    remainingCalories: remaining,
    goalLabel,
    goalLabelFa: goalLabelFa[goalLabel] ?? goalLabel,
    todayCalories,
    profile,
  };

  // 1) Realtime WebSocket to the FastAPI backend (fast, deterministic).
  try {
    const viaSocket = await streamCoachViaSocket(history, context, onToken);
    if (viaSocket && viaSocket.trim().length > 0) return viaSocket;
  } catch {
    /* fall through to the provider chain */
  }

  // 2) Live LLM provider (Gemini when configured) with first-token deadline.
  const provider = getAIProvider();
  let emitted = '';
  try {
    emitted = await collectStream(provider.streamCoachChat(history, context), onToken);
    if (emitted.trim().length > 0) return emitted;
    throw new Error('Empty coach response');
  } catch (error) {
    if (emitted.trim().length > 0) return emitted;
    console.warn(
      `[ai] coach stream unavailable (${error === TIMEOUT ? 'timeout' : 'error'}); using the offline mock coach.`,
      error === TIMEOUT ? '' : error,
    );
  }

  // 3) Deterministic offline mock — pure local logic, always answers.
  const mockFull = await collectStream(mockAI.streamCoachChat(history, context), onToken);
  return mockFull;
}
