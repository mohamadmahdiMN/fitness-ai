/**
 * Minimal browser-safe Google Gemini (AI Studio) client.
 *
 * Uses the public REST endpoint with `x-goog-api-key`, which is CORS-enabled,
 * so it works from a Vite single-page app without a backend proxy.
 */

const DEFAULT_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';
const RETRYABLE_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);
const MAX_ATTEMPTS = 3;

export interface GeminiInlineImage {
  mimeType: string;
  data: string;
}

export type GeminiPart = { text: string } | { inlineData: GeminiInlineImage };

export interface GeminiContent {
  role: 'user' | 'model';
  parts: GeminiPart[];
}

export interface GeminiSchema {
  type: 'STRING' | 'NUMBER' | 'INTEGER' | 'BOOLEAN' | 'OBJECT' | 'ARRAY';
  description?: string;
  nullable?: boolean;
  enum?: string[];
  properties?: Record<string, GeminiSchema>;
  items?: GeminiSchema;
  required?: string[];
}

export interface GeminiGenerationConfig {
  temperature?: number;
  topP?: number;
  topK?: number;
  maxOutputTokens?: number;
  responseMimeType?: string;
  responseSchema?: GeminiSchema;
}

export interface GeminiRequest {
  contents: GeminiContent[];
  systemInstruction?: string;
  generationConfig?: GeminiGenerationConfig;
  /** Timeout for the whole request in milliseconds. */
  timeoutMs?: number;
  signal?: AbortSignal;
}

export class GeminiApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'GeminiApiError';
    this.status = status;
  }
}

export interface GeminiClientOptions {
  apiKey: string;
  model?: string;
  baseUrl?: string;
}

export class GeminiClient {
  readonly model: string;
  private readonly apiKey: string;
  private readonly baseUrl: string;

  constructor(options: GeminiClientOptions) {
    this.apiKey = options.apiKey.trim();
    this.model = (options.model ?? '').trim() || 'gemini-3.5-flash-lite';
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/$/, '');
  }

  /** Generate a single JSON document constrained by `responseSchema`. */
  async generateJson<T>(request: GeminiRequest): Promise<T> {
    const response = await this.post(request);
    const payload = (await response.json()) as GeminiResponse;
    const text = extractText(payload);
    if (!text.trim()) throw new GeminiApiError('Gemini returned an empty response', 200);
    return parseJson<T>(text);
  }

  /**
   * Stream plain text tokens from `streamGenerateContent?alt=sse`.
   * Yields text fragments as they arrive; throws on transport errors.
   */
  async *streamText(request: GeminiRequest): AsyncGenerator<string> {
    const url = `${this.baseUrl}/models/${encodeURIComponent(this.model)}:streamGenerateContent?alt=sse`;
    const timeout = request.timeoutMs ?? 90_000;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('Gemini stream timed out')), timeout);
    const onAbort = () => controller.abort(request.signal?.reason);
    request.signal?.addEventListener('abort', onAbort);

    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': this.apiKey,
        },
        body: JSON.stringify(this.toPayload(request)),
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new GeminiApiError(await readError(response), response.status);
      }
      if (!response.body) throw new GeminiApiError('Gemini streaming returned no body', response.status);

      reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let boundary = findEventBoundary(buffer);
        while (boundary !== -1) {
          const event = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary).replace(/^(\r?\n){2}/, '');
          for (const token of eventToTokens(event)) yield token;
          boundary = findEventBoundary(buffer);
        }
      }

      buffer += decoder.decode();
      for (const token of eventToTokens(buffer)) yield token;
    } finally {
      clearTimeout(timer);
      request.signal?.removeEventListener('abort', onAbort);
      try {
        await reader?.cancel();
      } catch {
        /* already closed */
      }
    }
  }

  private async post(request: GeminiRequest): Promise<Response> {
    const url = `${this.baseUrl}/models/${encodeURIComponent(this.model)}:generateContent`;
    let lastError: unknown = null;

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const timeout = request.timeoutMs ?? 120_000;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(new Error('Gemini request timed out')), timeout);
      const onAbort = () => controller.abort(request.signal?.reason);
      request.signal?.addEventListener('abort', onAbort);

      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': this.apiKey,
          },
          body: JSON.stringify(this.toPayload(request)),
          signal: controller.signal,
        });

        if (response.ok) return response;

        const message = await readError(response);
        lastError = new GeminiApiError(message, response.status);
        if (!RETRYABLE_STATUS.has(response.status) || attempt === MAX_ATTEMPTS) {
          throw lastError;
        }
      } catch (err) {
        lastError = err;
        const retryable =
          err instanceof GeminiApiError
            ? RETRYABLE_STATUS.has(err.status)
            : !(err instanceof DOMException && err.name === 'AbortError' && request.signal?.aborted);
        if (!retryable || attempt === MAX_ATTEMPTS) throw err;
      } finally {
        clearTimeout(timer);
        request.signal?.removeEventListener('abort', onAbort);
      }

      await sleep(600 * attempt);
    }

    throw lastError instanceof Error ? lastError : new Error('Gemini request failed');
  }

  private toPayload(request: GeminiRequest) {
    const generationConfig: Record<string, unknown> = {};
    if (request.generationConfig) {
      const { responseSchema, ...rest } = request.generationConfig;
      Object.assign(generationConfig, rest);
      if (responseSchema) {
        generationConfig.responseMimeType = 'application/json';
        generationConfig.responseSchema = responseSchema;
      }
    }

    return {
      ...(request.systemInstruction
        ? { systemInstruction: { parts: [{ text: request.systemInstruction }] } }
        : {}),
      contents: request.contents.map((content) => ({
        role: content.role,
        parts: content.parts.map(toApiPart),
      })),
      ...(Object.keys(generationConfig).length > 0 ? { generationConfig } : {}),
    };
  }
}

interface GeminiResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string; thought?: boolean }> };
    finishReason?: string;
  }>;
}

function toApiPart(part: GeminiPart) {
  if ('text' in part) return { text: part.text };
  return { inline_data: { mime_type: part.inlineData.mimeType, data: part.inlineData.data } };
}

function extractText(payload: GeminiResponse): string {
  const parts = payload.candidates?.[0]?.content?.parts ?? [];
  return parts
    .filter((part) => !part.thought && typeof part.text === 'string')
    .map((part) => part.text as string)
    .join('');
}

function findEventBoundary(buffer: string): number {
  const match = /\r?\n\r?\n/.exec(buffer);
  return match ? match.index : -1;
}

function* eventToTokens(event: string): Generator<string> {
  for (const line of event.split(/\r?\n/)) {
    if (!line.startsWith('data:')) continue;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') continue;
    try {
      const json = JSON.parse(payload) as GeminiResponse;
      const parts = json.candidates?.[0]?.content?.parts ?? [];
      for (const part of parts) {
        if (part.thought) continue;
        if (typeof part.text === 'string' && part.text.length > 0) yield part.text;
      }
    } catch {
      // Ignore keep-alive or malformed chunks; the stream may still recover.
    }
  }
}

async function readError(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { error?: { message?: string } };
    return data.error?.message ?? `Gemini request failed (${response.status})`;
  } catch {
    return `Gemini request failed (${response.status})`;
  }
}

/** Tolerant JSON parse: strips markdown fences and trailing prose. */
export function parseJson<T>(text: string): T {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.search(/[[{]/);
    const end = Math.max(cleaned.lastIndexOf('}'), cleaned.lastIndexOf(']'));
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1)) as T;
    }
    throw new Error('Gemini returned malformed JSON');
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
