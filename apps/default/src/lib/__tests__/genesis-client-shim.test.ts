import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeWindow, type FakeStorage } from './test-storage';
import { GenesisClient } from '@/lib/genesis-client-shim';
import { setSecret } from '@/lib/local-secrets';

let fake: FakeStorage | null = null;

beforeEach(() => {
  fake = installFakeWindow();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{"ok":true}', { status: 200, headers: { 'content-type': 'application/json' } })),
  );
});

afterEach(() => {
  fake?.restore();
  fake = null;
  vi.unstubAllGlobals();
});

describe('genesis-client shim', () => {
  it('substitutes the secret into headers and body', async () => {
    setSecret('openai', 'sk-local-test');
    const client = new GenesisClient({ spaceId: 'local' });
    const response = await client.proxy({
      secretAlias: 'openai',
      url: 'http://localhost:9999/v1/chat/completions',
      method: 'POST',
      headers: { Authorization: 'Bearer {{secret}}' },
      body: { api_key: '{{secret}}', model: 'local' },
    });

    expect(response.ok).toBe(true);
    const call = vi.mocked(fetch).mock.calls[0];
    expect((call[1]?.headers as Record<string, string>).Authorization).toBe('Bearer sk-local-test');
    expect(String(call[1]?.body)).toContain('sk-local-test');
  });

  it('refuses to call the network when the secret is missing', async () => {
    const client = new GenesisClient();
    await expect(
      client.proxy({
        secretAlias: 'missing',
        url: 'http://localhost:9999/x',
        headers: { Authorization: 'Bearer {{secret}}' },
      }),
    ).rejects.toThrow(/not configured/i);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('blocks non-loopback hosts by default', async () => {
    const client = new GenesisClient();
    await expect(
      client.proxy({ secretAlias: 'any', url: 'https://example.com/api' }),
    ).rejects.toThrow(/blocked/i);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('drops prototype-pollution keys from the body', async () => {
    const client = new GenesisClient();
    const body = JSON.parse('{"__proto__":{"polluted":true},"safe":"yes"}') as Record<string, unknown>;
    await client.proxy({ secretAlias: 'any', url: 'http://localhost:9999/x', method: 'POST', body });
    const sent = String(vi.mocked(fetch).mock.calls[0][1]?.body);
    expect(sent).toContain('safe');
    expect(sent).not.toContain('polluted');
  });

  it('rejects an empty url', async () => {
    const client = new GenesisClient();
    await expect(client.proxy({ secretAlias: 'any', url: '  ' })).rejects.toThrow(/url/i);
  });
});
