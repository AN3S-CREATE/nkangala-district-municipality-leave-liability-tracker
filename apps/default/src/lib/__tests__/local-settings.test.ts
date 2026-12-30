import { afterEach, describe, expect, it, vi } from 'vitest';
import { installFakeWindow, type FakeStorage } from './test-storage';
import {
  DEFAULT_SETTINGS,
  getActiveProfile,
  getLocalSettings,
  saveLocalSettings,
  subscribeLocalSettings,
} from '@/lib/local-settings';

let fake: FakeStorage | null = null;

afterEach(() => {
  fake?.restore();
  fake = null;
});

describe('local settings', () => {
  it('returns defaults when storage is unavailable', () => {
    const settings = getLocalSettings();
    expect(settings.llmBaseUrl).toBe(DEFAULT_SETTINGS.llmBaseUrl);
    expect(settings.llmModel).toBe(DEFAULT_SETTINGS.llmModel);
    expect(settings.allowExternalEgress).toBe(false);
    expect(settings.profiles.length).toBeGreaterThan(0);
  });

  it('persists and reloads settings', () => {
    fake = installFakeWindow();
    const saved = saveLocalSettings({
      ...DEFAULT_SETTINGS,
      llmBaseUrl: 'http://localhost:1234/v1/',
      llmModel: ' qwen ',
      allowExternalEgress: true,
    });
    expect(saved.llmBaseUrl).toBe('http://localhost:1234/v1');
    expect(saved.llmModel).toBe('qwen');
    const reloaded = getLocalSettings();
    expect(reloaded.llmBaseUrl).toBe('http://localhost:1234/v1');
    expect(reloaded.allowExternalEgress).toBe(true);
  });

  it('sanitizes invalid URLs and unknown active profiles', () => {
    fake = installFakeWindow();
    fake.localStorage.setItem(
      'genesis:settings',
      JSON.stringify({
        llmBaseUrl: 'not a url',
        llmModel: '',
        allowExternalEgress: 'yes',
        activeProfileId: 'missing-profile',
        profiles: [{ id: 'ops', name: 'Ops', email: '', role: '', division: '' }],
      }),
    );
    const settings = getLocalSettings();
    expect(settings.llmBaseUrl).toBe(DEFAULT_SETTINGS.llmBaseUrl);
    expect(settings.llmModel).toBe(DEFAULT_SETTINGS.llmModel);
    expect(settings.allowExternalEgress).toBe(false);
    expect(settings.activeProfileId).toBe('ops');
  });

  it('notifies subscribers and resolves the active profile', () => {
    fake = installFakeWindow();
    const seen: string[] = [];
    const unsubscribe = subscribeLocalSettings((next) => seen.push(next.llmModel));
    saveLocalSettings({ ...DEFAULT_SETTINGS, llmModel: 'llama3.2' });
    unsubscribe();
    saveLocalSettings({ ...DEFAULT_SETTINGS, llmModel: 'ignored' });
    expect(seen).toEqual(['llama3.2']);
    expect(getActiveProfile().id).toBe(DEFAULT_SETTINGS.activeProfileId);
  });

  it('never throws when localStorage is full', () => {
    fake = installFakeWindow({ quotaBytes: 10 });
    expect(() => saveLocalSettings(DEFAULT_SETTINGS)).not.toThrow();
  });

  it('recovers from corrupted stored JSON', () => {
    fake = installFakeWindow();
    fake.localStorage.setItem('genesis:settings', '{not json');
    expect(getLocalSettings().llmModel).toBe(DEFAULT_SETTINGS.llmModel);
    vi.restoreAllMocks();
  });
});
