/**
 * Local LLM client for Ollama / LM Studio (OpenAI-compatible).
 *
 * Default endpoint: http://localhost:11434/v1 (Ollama)
 * Alternative:      http://localhost:1234/v1 (LM Studio)
 *
 * - 15 s CONNECTION timeout (cleared as soon as response headers arrive).
 * - Zero automatic retries on POST.
 * - Egress is bounded: non-loopback hosts require the Settings opt-in.
 * - Prompts, responses and secrets are never logged.
 */
import { getLocalSettings } from './local-settings';
import { assertEgressAllowed, EgressBlockedError } from './local-egress';

export interface LlmMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export type LocalLlmErrorKind = 'timeout' | 'network' | 'http' | 'egress' | 'aborted';

export class LocalLlmError extends Error {
  constructor(
    readonly kind: LocalLlmErrorKind,
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'LocalLlmError';
  }
}

export const CONNECTION_TIMEOUT_MS = 15_000;

export interface LlmRequestOptions {
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  /** Override endpoint/model (used by Settings' "Test connection"). */
  baseUrl?: string;
  model?: string;
}

function chatCompletionsUrl(baseUrl: string): string {
  const trimmed = baseUrl.replace(/\/+$/, '');
  if (trimmed.endsWith('/chat/completions')) return trimmed;
  return `${trimmed}/chat/completions`;
}

function combineSignals(a: AbortSignal | undefined, b: AbortSignal): AbortSignal {
  if (a == null) return b;
  const anyFn = (AbortSignal as unknown as { any?: (signals: AbortSignal[]) => AbortSignal }).any;
  return typeof anyFn === 'function' ? anyFn([a, b]) : b;
}

interface OpenStreamResult {
  response: Response;
  clearTimer: () => void;
}

async function openChatStream(
  messages: LlmMessage[],
  options: LlmRequestOptions,
): Promise<OpenStreamResult> {
  const settings = getLocalSettings();
  const baseUrl = options.baseUrl ?? settings.llmBaseUrl;
  const model = options.model ?? settings.llmModel;
  const url = chatCompletionsUrl(baseUrl);

  try {
    assertEgressAllowed(url);
  } catch (err) {
    if (err instanceof EgressBlockedError) {
      throw new LocalLlmError('egress', err.message);
    }
    throw err;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new DOMException('Local LLM connection timed out.', 'TimeoutError'));
  }, CONNECTION_TIMEOUT_MS);
  const signal = combineSignals(options.signal, controller.signal);

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model,
        messages,
        stream: true,
        temperature: options.temperature ?? 0.2,
        ...(options.maxTokens != null ? { max_tokens: options.maxTokens } : {}),
      }),
      signal,
    });
  } catch (err) {
    clearTimeout(timer);
    if (options.signal?.aborted) {
      throw new LocalLlmError('aborted', 'The request was cancelled.');
    }
    if (
      controller.signal.aborted ||
      (err instanceof DOMException && (err.name === 'TimeoutError' || err.name === 'AbortError'))
    ) {
      throw new LocalLlmError(
        'timeout',
        `No response from the local model within ${CONNECTION_TIMEOUT_MS / 1000}s. Is Ollama or LM Studio running?`,
      );
    }
    throw new LocalLlmError(
      'network',
      `Could not reach the local model at ${url}. Is Ollama or LM Studio running?`,
    );
  }

  // Connection established: the 15 s budget applies to connecting, not to
  // how long the model takes to generate.
  clearTimeout(timer);

  if (!response.ok) {
    let detail = '';
    try {
      detail = (await response.text()).slice(0, 300);
    } catch {
      // ignore body read failures
    }
    throw new LocalLlmError(
      'http',
      `Local model returned HTTP ${response.status}. ${detail}`.trim(),
      response.status,
    );
  }

  return { response, clearTimer: () => clearTimeout(timer) };
}

/**
 * Streams assistant text deltas from the local OpenAI-compatible endpoint.
 * Falls back to a single chunk when the server answers with plain JSON.
 */
export async function* streamChatCompletion(
  messages: LlmMessage[],
  options: LlmRequestOptions = {},
): AsyncGenerator<string, void, unknown> {
  const { response } = await openChatStream(messages, options);
  const contentType = response.headers.get('content-type') ?? '';

  if (!contentType.includes('text/event-stream') || response.body == null) {
    const text = await response.text();
    try {
      const parsed = JSON.parse(text) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = parsed.choices?.[0]?.message?.content;
      if (typeof content === 'string' && content !== '') yield content;
      return;
    } catch {
      if (text.trim() !== '') yield text;
      return;
    }
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const payload = trimmed.slice(5).trim();
        if (payload === '' || payload === '[DONE]') continue;
        try {
          const parsed = JSON.parse(payload) as {
            choices?: Array<{ delta?: { content?: string }; message?: { content?: string } }>;
          };
          const delta =
            parsed.choices?.[0]?.delta?.content ?? parsed.choices?.[0]?.message?.content;
          if (typeof delta === 'string' && delta !== '') yield delta;
        } catch {
          // Ignore keep-alives and malformed chunks; the next chunk may be valid.
        }
      }
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
      // already closed
    }
  }
}

/** Non-streaming convenience wrapper (joins the stream). */
export async function completeChatCompletion(
  messages: LlmMessage[],
  options: LlmRequestOptions = {},
): Promise<string> {
  let out = '';
  for await (const delta of streamChatCompletion(messages, options)) out += delta;
  return out.trim();
}

/** Fast reachability probe for the Settings panel (GET /models). */
export async function pingLocalLlm(
  baseUrl?: string,
  timeoutMs = 5_000,
): Promise<{ ok: boolean; detail: string }> {
  const settings = getLocalSettings();
  const base = (baseUrl ?? settings.llmBaseUrl).replace(/\/+$/, '');
  const url = `${base}/models`;
  try {
    assertEgressAllowed(url);
    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok) return { ok: false, detail: `HTTP ${response.status}` };
    return { ok: true, detail: 'Local model server reachable.' };
  } catch (err) {
    if (err instanceof EgressBlockedError) return { ok: false, detail: err.message };
    return {
      ok: false,
      detail: err instanceof Error ? err.message : 'Local model server unreachable.',
    };
  }
}
