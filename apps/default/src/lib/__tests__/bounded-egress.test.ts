import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  assertEgressAllowed,
  EgressBlockedError,
  isLoopbackHost,
} from '@/lib/local-egress';
import { boundedUrlTransform } from '@/lib/safe-url';

afterEach(() => {
  vi.doUnmock('@/lib/local-settings');
  vi.resetModules();
});

describe('bounded egress', () => {
  it('recognises loopback hosts', () => {
    expect(isLoopbackHost('localhost')).toBe(true);
    expect(isLoopbackHost('127.0.0.1')).toBe(true);
    expect(isLoopbackHost('::1')).toBe(true);
    expect(isLoopbackHost('example.com')).toBe(false);
  });

  it('allows loopback and in-memory URLs by default', () => {
    expect(assertEgressAllowed('http://localhost:11434/v1/models').hostname).toBe('localhost');
    expect(assertEgressAllowed('http://127.0.0.1:4173/').hostname).toBe('127.0.0.1');
    expect(assertEgressAllowed('blob:http://localhost/abc').protocol).toBe('blob:');
    expect(assertEgressAllowed('data:text/plain,hello').protocol).toBe('data:');
  });

  it('blocks non-loopback hosts by default', () => {
    expect(() => assertEgressAllowed('https://api.taskade.com/x')).toThrow(EgressBlockedError);
    expect(() => assertEgressAllowed('https://example.com')).toThrow(/blocked/i);
  });

  it('permits non-loopback hosts only after the settings opt-in', async () => {
    vi.doMock('@/lib/local-settings', () => ({
      getLocalSettings: () => ({ allowExternalEgress: true }),
    }));
    vi.resetModules();
    const mod = await import('@/lib/local-egress');
    expect(mod.assertEgressAllowed('https://example.com').hostname).toBe('example.com');
  });
});

describe('bounded URL transform', () => {
  it('keeps local and non-network URLs', () => {
    expect(boundedUrlTransform('/media/logo.png')).toBe('/media/logo.png');
    expect(boundedUrlTransform('#section')).toBe('#section');
    expect(boundedUrlTransform('http://localhost:11434/x')).toBe('http://localhost:11434/x');
    expect(boundedUrlTransform('data:image/png;base64,AA')).toBe('data:image/png;base64,AA');
    expect(boundedUrlTransform('mailto:hr@example.com')).toBe('mailto:hr@example.com');
  });

  it('blanks remote and script URLs by default', () => {
    expect(boundedUrlTransform('https://evil.example.com/a.png')).toBe('');
    expect(boundedUrlTransform('javascript:alert(1)')).toBe('');
  });

  it('keeps remote URLs when external egress is enabled', async () => {
    vi.doMock('@/lib/local-settings', () => ({
      getLocalSettings: () => ({ allowExternalEgress: true }),
    }));
    vi.resetModules();
    const mod = await import('@/lib/safe-url');
    expect(mod.boundedUrlTransform('https://example.com/a.png')).toBe('https://example.com/a.png');
  });
});
