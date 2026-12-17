import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MessageCircle, Send, Plus, Trash2 } from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { useLanguageStore } from '@/store/languageStore';
import { useToastStore } from '@/store/toastStore';
import {
  getSessions, createSession, deleteSession, getMessages, saveMessage, quickPrompts, streamCoachReply,
} from '@/lib/services/coach';
import { getFoodLogsRange } from '@/lib/services/foodLogs';
import type { ChatSession, ChatMessage, Language } from '@/lib/types';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { cn } from '@/utils/cn';
import { todayStr } from '@/utils/formatters';
import { errorMessage } from '@/lib/utils';

export function CoachPage() {
  const { t } = useTranslation();
  const { user, profile } = useAuthStore();
  const language = useLanguageStore((s) => s.language) as Language;
  const push = useToastStore((s) => s.push);

  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [streamText, setStreamText] = useState('');
  const [todayCalories, setTodayCalories] = useState<number | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!user) return;
    (async () => {
      try {
        const s = await getSessions(user.id);
        setSessions(s);
        if (s.length > 0) setActiveId(s[0].id);
        const logs = await getFoodLogsRange(user.id, todayStr());
        setTodayCalories(
          logs.filter((l) => l.logged_date === todayStr()).reduce((a, l) => a + l.total_calories, 0)
        );
      } catch (err) {
        push(errorMessage(err, t('errors.generic')), 'error');
      }
    })();
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!activeId) return;
    (async () => {
      try {
        setMessages(await getMessages(activeId));
      } catch { /* noop */ }
    })();
  }, [activeId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamText]);

  async function newChat() {
    if (!user) return;
    try {
      const s = await createSession(user.id, language, language === 'fa' ? 'گفتگوی جدید' : 'New Chat');
      setSessions((prev) => [s, ...prev]);
      setActiveId(s.id);
      setMessages([]);
    } catch (err) {
      push(errorMessage(err, t('errors.generic')), 'error');
    }
  }

  async function send(text?: string) {
    const content = (text ?? input).trim();
    if (!content || !user || streaming) return;
    setInput('');
    setStreaming(true);
    setStreamText('');

    // Optimistic local echo first — the answer must never depend on persistence.
    const history = [...messages.map((m) => ({ role: m.role, content: m.content })), { role: 'user', content }];
    setMessages((prev) => [
      ...prev,
      { id: 'tmp-user', session_id: activeId ?? 'local', role: 'user', content, created_at: new Date().toISOString() },
    ]);

    // Session: server-backed when possible, ephemeral-local when the backend
    // is unreachable (the coach still answers via WS → Gemini → offline mock).
    let sessionId = activeId;
    let serverBacked = !!sessionId;
    if (!sessionId) {
      try {
        const s = await createSession(user.id, language, content.slice(0, 40));
        sessionId = s.id;
        serverBacked = true;
        setSessions((prev) => [s, ...prev]);
        setActiveId(s.id);
      } catch {
        sessionId = `local-${crypto.randomUUID()}`;
      }
    }
    if (serverBacked) {
      void saveMessage(sessionId, 'user', content).catch(() => { /* best-effort */ });
    }

    // Today's intake is context, not a gate: default to last known value on failure.
    const caloriesToday = await getFoodLogsRange(user.id, todayStr())
      .then((logs) => logs.filter((l) => l.logged_date === todayStr()).reduce((a, l) => a + l.total_calories, 0))
      .catch(() => todayCalories);
    if (caloriesToday != null) setTodayCalories(caloriesToday);

    let full = '';
    try {
      full = await streamCoachReply({
        profile,
        language,
        history,
        todayCalories: caloriesToday,
        userName: user.email?.split('@')[0] ?? '',
        onToken: (tok) => setStreamText((prev) => prev + tok),
      });
    } catch (err) {
      // streamCoachReply has an offline-mock final fallback; reaching here means
      // even that failed — surface the streamed partial (if any) instead of nothing.
      console.warn('[coach] reply stream failed entirely', err);
    } finally {
      setStreaming(false);
      setStreamText('');
    }

    if (full.trim()) {
      setMessages((prev) => [
        ...prev,
        { id: 'tmp-ai', session_id: sessionId!, role: 'assistant', content: full, created_at: new Date().toISOString() },
      ]);
      if (serverBacked) {
        try {
          await saveMessage(sessionId, 'assistant', full);
          setMessages(await getMessages(sessionId));
        } catch {
          /* keep the local copy; persistence is best-effort */
        }
      }
    } else {
      push(errorMessage(new Error('coach-no-reply'), t('errors.generic')), 'error');
    }
  }

  async function removeSession(id: string) {
    if (!user) return;
    try {
      await deleteSession(user.id, id);
      setSessions((prev) => prev.filter((s) => s.id !== id));
      if (activeId === id) { setActiveId(null); setMessages([]); }
    } catch (err) {
      push(errorMessage(err, t('errors.generic')), 'error');
    }
  }

  const prompts = quickPrompts(
    language,
    profile ? Math.max(0, profile.target_calories - (todayCalories ?? 0)) : null
  );

  return (
    <div className="grid h-[calc(100vh-9rem)] gap-4 lg:grid-cols-[280px_1fr]">
      {/* Sessions sidebar */}
      <Card className="hidden lg:flex lg:flex-col">
        <CardContent className="flex min-h-0 flex-1 flex-col p-4">
          <Button className="mb-3 w-full" onClick={newChat}><Plus className="size-4" />{t('coach.newChat')}</Button>
          <div className="min-h-0 flex-1 space-y-1 overflow-y-auto">
            {sessions.map((s) => (
              <div
                key={s.id}
                className={cn(
                  'group flex cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-sm transition-colors',
                  activeId === s.id ? 'bg-emerald-50 dark:bg-emerald-900/20' : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                )}
                onClick={() => setActiveId(s.id)}
              >
                <span className="truncate">{s.title}</span>
                <button onClick={(e) => { e.stopPropagation(); removeSession(s.id); }} className="opacity-0 transition-opacity group-hover:opacity-100">
                  <Trash2 className="size-4 text-slate-400 hover:text-rose-500" />
                </button>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Chat */}
      <Card className="flex min-h-0 flex-col">
        <CardContent className="flex min-h-0 flex-1 flex-col p-4">
          {messages.length === 0 && !streaming && (
            <div className="flex flex-1 flex-col items-center justify-center text-center text-slate-400">
              <MessageCircle className="mb-3 size-12" />
              <p className="text-sm">{t('coach.emptyState')}</p>
              <div className="mt-6 grid max-w-lg gap-2">
                {prompts.map((p) => (
                  <button
                    key={p}
                    onClick={() => send(p)}
                    className="rounded-xl border border-slate-200 px-4 py-2.5 text-start text-xs transition-colors hover:border-emerald-400 hover:text-emerald-700 dark:border-slate-700 dark:hover:border-emerald-600 dark:hover:text-emerald-300"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto">
            {messages.map((m) => (
              <div key={m.id} className={cn('flex', m.role === 'user' ? 'justify-end' : 'justify-start')}>
                <div
                  className={cn(
                    'max-w-[80%] whitespace-pre-wrap px-4 py-2.5 text-sm leading-relaxed',
                    m.role === 'user'
                      ? 'rounded-3xl rounded-ee-md bg-gradient-to-br from-emerald-600 to-teal-600 text-white shadow-glow'
                      : 'rounded-3xl rounded-ss-md border border-slate-200/80 bg-white text-slate-800 shadow-soft dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'
                  )}
                >
                  {m.content}
                </div>
              </div>
            ))}
            {streaming && streamText && (
              <div className="flex justify-start">
                <div className="max-w-[80%] whitespace-pre-wrap rounded-3xl rounded-ss-md border border-slate-200/80 bg-white px-4 py-2.5 text-sm leading-relaxed shadow-soft dark:border-slate-700 dark:bg-slate-800">
                  {streamText}
                  <span className="ms-1 inline-block h-4 w-0.5 animate-pulse bg-emerald-500 align-middle" />
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          <div className="mt-3 flex items-end gap-2">
            <textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); }
              }}
              placeholder={t('coach.inputPlaceholder')}
              className="max-h-32 flex-1 resize-none rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
            />
            <Button onClick={() => send()} disabled={!input.trim() || streaming}>
              <Send className="size-4 rtl:rotate-180" />
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
