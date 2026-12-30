import { afterEach, describe, expect, it } from 'vitest';
import { installFakeWindow, type FakeStorage } from './test-storage';
import {
  deleteSecret,
  getSecret,
  hasUnresolvedSecret,
  listSecretAliases,
  normalizeSecretAlias,
  resolveSecretTemplate,
  setSecret,
} from '@/lib/local-secrets';

let fake: FakeStorage | null = null;

afterEach(() => {
  fake?.restore();
  fake = null;
});

describe('local secret vault', () => {
  it('normalizes aliases', () => {
    expect(normalizeSecretAlias(' openai key ')).toBe('OPENAI_KEY');
    expect(normalizeSecretAlias('__proto__')).toBe('PROTO');
    expect(normalizeSecretAlias('')).toBe('');
  });

  it('stores, lists, resolves and deletes secrets without exposing values', () => {
    fake = installFakeWindow();
    setSecret('openai', 'sk-local-test');
    expect(getSecret('OPENAI')).toBe('sk-local-test');
    expect(listSecretAliases()).toContain('OPENAI');
    expect(JSON.stringify(listSecretAliases())).not.toContain('sk-local-test');

    expect(resolveSecretTemplate('Bearer {{secret}}', 'openai')).toBe('Bearer sk-local-test');
    expect(resolveSecretTemplate('Key {{secret:openai}}')).toBe('Key sk-local-test');

    deleteSecret('openai');
    expect(getSecret('openai')).toBeUndefined();
  });

  it('leaves unresolved placeholders visible instead of silently blanking them', () => {
    fake = installFakeWindow();
    const unresolved = resolveSecretTemplate('Bearer {{secret}}', 'missing');
    expect(unresolved).toBe('Bearer {{secret}}');
    expect(hasUnresolvedSecret(unresolved)).toBe(true);
    expect(hasUnresolvedSecret('Bearer abc')).toBe(false);
  });

  it('is a no-op without browser storage', () => {
    expect(() => setSecret('x', 'y')).not.toThrow();
    expect(getSecret('x')).toBeUndefined();
  });
});
