import { apiBaseUrl, getAccessToken } from '@/lib/api/client';
import type { Language } from '@/lib/types';

/**
 * WebSocket coach channel (PDF §4: WebSocket for realtime client-server chat).
 * Protocol with backend/app/main.py `coach_ws`:
 *   -> { messages: [{role, content}], context: {...} }
 *   <- { type: "token", content } ... { type: "done" }
 * Returns the full reply, or null when the backend is not configured / fails,
 * in which case the caller falls back to the streaming provider chain.
 */
export interface CoachSocketContext {
  name: string;
  language: Language;
  remainingCalories: number | null;
  todayCalories: number | null;
  goalLabel: string;
  goalLabelFa: string;
}

export async function streamCoachViaSocket(
  history: { role: string; content: string }[],
  context: CoachSocketContext,
  onToken: (token: string) => void,
  timeoutMs = 20000,
): Promise<string | null> {
  const token = getAccessToken() ?? '';
  // Same-origin deployment (FastAPI serves the SPA): derive wss/ws from the page URL.
  const wsOrigin = apiBaseUrl.replace(/^http/, 'ws')
    || `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}`;
  const wsUrl = `${wsOrigin}/api/v1/coach/ws?token=${encodeURIComponent(token)}`;

  return new Promise((resolve) => {
    let settled = false;
    let full = '';
    let ws: WebSocket;
    const finish = (value: string | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(connectTimer);
      try { ws?.close(); } catch { /* already closed */ }
      resolve(value);
    };
    const timer = setTimeout(() => finish(full.trim() ? full : null), timeoutMs);
    // Fail over fast when the backend socket never opens (wrong port, down, auth): 
    const connectTimer = setTimeout(() => finish(null), 5_000);

    try {
      ws = new WebSocket(wsUrl);
    } catch {
      finish(null);
      return;
    }
    ws.onopen = () => {
      clearTimeout(connectTimer);
      ws.send(JSON.stringify({
        messages: history,
        context: {
          name: context.name,
          language: context.language,
          remaining_calories: context.remainingCalories,
          today_calories: context.todayCalories,
          goal_label: context.goalLabel,
          goal_label_fa: context.goalLabelFa,
        },
      }));
    };
    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as { type?: string; content?: string };
        if (msg.type === 'token' && msg.content) {
          full += msg.content;
          onToken(msg.content);
        } else if (msg.type === 'done') {
          finish(full);
        }
      } catch {
        finish(full.trim() ? full : null);
      }
    };
    ws.onerror = () => finish(full.trim() ? full : null);
    ws.onclose = () => finish(full.trim() ? full : null);
  });
}
