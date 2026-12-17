import { GeminiProvider } from '@/lib/ai/geminiProvider';
import { MockAIProvider } from '@/lib/ai/mockProvider';
import type { AIProvider } from '@/lib/ai/types';

const rawKey = (import.meta.env.VITE_GEMINI_API_KEY ?? '').trim();

/** Model used for every live AI call (override with VITE_GEMINI_MODEL). */
export const geminiModel = (import.meta.env.VITE_GEMINI_MODEL ?? '').trim() || 'gemini-3.5-flash-lite';

/** True when a Gemini API key is configured at build time. */
export const isLiveAI = rawKey.length > 0;

/** Provider that will be used first (`gemini` or `mock`). */
export const activeAIProviderName = isLiveAI ? 'gemini' : 'mock';

/** Deterministic offline engine — also the safety net when a live call fails. */
export const mockAI = new MockAIProvider();

let provider: AIProvider | null = null;

export function getAIProvider(): AIProvider {
  if (!provider) {
    provider = isLiveAI ? new GeminiProvider(rawKey, geminiModel) : mockAI;
  }
  return provider;
}

export interface AIResult<T> {
  result: T;
  /** Provider that actually produced the result (`gemini` or `mock`). */
  provider: string;
  /** True when the live provider failed and the offline engine stepped in. */
  fellBack: boolean;
}

/**
 * Run an AI task with graceful degradation: if Gemini is configured but fails
 * (network, quota, safety block, invalid JSON), retry once with the
 * deterministic mock engine so the product never hard-fails.
 */
export async function withAIFallback<T>(
  label: string,
  task: (ai: AIProvider) => Promise<T>
): Promise<AIResult<T>> {
  const ai = getAIProvider();
  if (ai.name === mockAI.name) {
    return { result: await task(ai), provider: ai.name, fellBack: false };
  }

  try {
    return { result: await task(ai), provider: ai.name, fellBack: false };
  } catch (error) {
    console.warn(`[ai] ${label} failed on ${ai.name}; falling back to the offline mock engine.`, error);
    return { result: await task(mockAI), provider: mockAI.name, fellBack: true };
  }
}
