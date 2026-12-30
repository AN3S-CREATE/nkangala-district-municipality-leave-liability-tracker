import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeWindow, type FakeStorage } from './test-storage';
import {
  CONNECTION_TIMEOUT_MS,
  LocalLlmError,
  completeChatCompletion,
  pingLocalLlm,
} from '@/lib/local-llm';
import { getLocalSettings, saveLocalSettings } from '@/lib/local-settings';

const messages = [{ role: 'user' as const, content: 'Hello' }];

let fake: FakeStorage | null = null;

beforeEach(() => {
  fake = installFakeWindow();
});

afterEach(() => {
  fake?.restore();
  fake = null;
  vi.unstubAllGlobals();
});

function stubFetch(implementation: ReturnType<typeof vi.fn>): void {
  vi.stubGlobal('fetch', implementation);
}

describe('local LLM client', () => {
  it('parses OpenAI-compatible SSE deltas', async () => {
    stubFetch(
      vi.fn(
        async () =>
          new Response(
            'data: {"choices":[{"delta":{"content":"Hi "}}]}\n\ndata: {"choices":[{"delta":{"content":"there"}}]}\n\ndata: [DONE]\n',
            { status: 200, headers: { 'content-type': 'text/event-stream' } },
          ),
      ),
    );
    await expect(completeChatCompletion(messages)).resolves.toBe('Hi there');
  });

  it('accepts a plain JSON completion response', async () => {
    stubFetch(
      vi.fn(
        async () =>
          new Response(JSON.stringify({ choices: [{ message: { content: 'Plain answer' } }] }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
      ),
    );
    await expect(completeChatCompletion(messages)).resolves.toBe('Plain answer');
  });

  it('posts to <base>/chat/completions with the configured model and no retries', async () => {
    const fetchMock = vi.fn(async () => new Response('nope', { status: 500 }));
    stubFetch(fetchMock);
    await expect(completeChatCompletion(messages)).rejects.toBeInstanceOf(LocalLlmError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${getLocalSettings().llmBaseUrl}/chat/completions`);
    const body = JSON.parse(String(init.body)) as { model: string; stream: boolean };
    expect(body.model).toBe(getLocalSettings().llmModel);
    expect(body.stream).toBe(true);
    expect(init.method).toBe('POST');
  });

  it('classifies HTTP, network and timeout failures', async () => {
    stubFetch(vi.fn(async () => new Response('boom', { status: 503 })));
    await expect(completeChatCompletion(messages)).rejects.toMatchObject({ kind: 'http', status: 503 });

    stubFetch(vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    await expect(completeChatCompletion(messages)).rejects.toMatchObject({ kind: 'network' });

    stubFetch(
      vi.fn(async () => Promise.reject(new DOMException('timed out', 'TimeoutError'))),
    );
    await expect(completeChatCompletion(messages)).rejects.toMatchObject({ kind: 'timeout' });
    expect(CONNECTION_TIMEOUT_MS).toBe(15_000);
  });

  it('blocks a non-loopback endpoint without the egress opt-in', async () => {
    saveLocalSettings({ ...getLocalSettings(), llmBaseUrl: 'https://example.com/v1' });
    const fetchMock = vi.fn();
    stubFetch(fetchMock);
    await expect(completeChatCompletion(messages)).rejects.toMatchObject({ kind: 'egress' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('probes the local server for the Settings test button', async () => {
    stubFetch(vi.fn(async () => new Response('{}', { status: 200 })));
    await expect(pingLocalLlm()).resolves.toMatchObject({ ok: true });

    stubFetch(vi.fn(async () => Promise.reject(new Error('refused'))));
    const failed = await pingLocalLlm();
    expect(failed.ok).toBe(false);
  });
});
