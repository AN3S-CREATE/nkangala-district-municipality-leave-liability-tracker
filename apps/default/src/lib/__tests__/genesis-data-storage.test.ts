import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeWindow, type FakeStorage } from './test-storage';

const SPACE_ID = 'clr8slhpxirn8c7p';
const LS_KEY = `genesis:local:db:${SPACE_ID}`;
const LEDGER = 'qQEiUbSedm69y2S8';

let fake: FakeStorage | null = null;

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  fake?.restore();
  fake = null;
  vi.resetModules();
});

async function importEngine() {
  return import('@/lib/genesis-data/client');
}

describe('genesis-data storage fallbacks', () => {
  it('hydrates from the localStorage mirror when IndexedDB is unavailable', async () => {
    fake = installFakeWindow();
    fake.localStorage.setItem(
      LS_KEY,
      JSON.stringify({
        spaceId: SPACE_ID,
        version: 1,
        seedGeneratedAt: '',
        updatedAt: '2026-01-01T00:00:00.000Z',
        projects: {
          [LEDGER]: [
            {
              id: 'persisted-1',
              parentId: null,
              fieldValues: { Name: 'Persisted Row', Title: 'Persisted Row' },
            },
          ],
        },
      }),
    );

    const engine = await importEngine();
    const rows = await engine.getNodes(LEDGER);
    expect(rows.map((row) => row.id)).toContain('persisted-1');

    const stats = await engine.getStorageStats();
    expect(stats.storageMode).toBe('localstorage');
    expect(stats.localStorageMirrored).toBe(true);
    engine.__resetGenesisDataForTests();
  });

  it('does not throw on QuotaExceededError and degrades to memory', async () => {
    fake = installFakeWindow({ quotaBytes: 100 });
    const engine = await importEngine();
    await engine.initializeGenesisData();

    const stats = await engine.getStorageStats();
    expect(stats.storageMode).toBe('memory');
    expect(stats.localStorageMirrored).toBe(false);
    // Data is still fully usable in memory.
    const rows = await engine.getNodes(LEDGER);
    expect(rows.length).toBeGreaterThan(0);
    engine.__resetGenesisDataForTests();
  });

  it('skips the localStorage mirror for payloads over 4 MB', async () => {
    fake = installFakeWindow();
    const engine = await importEngine();
    await engine.initializeGenesisData();

    const [first] = await engine.getNodes(LEDGER);
    const huge = 'x'.repeat(4_100_000);
    await engine.updateNode(LEDGER, first.id, { Notes: huge });

    const stats = await engine.getStorageStats();
    expect(stats.serializedBytes).toBeGreaterThan(4_000_000);
    expect(stats.localStorageMirrored).toBe(false);
    expect(fake.localStorage.getItem(LS_KEY) ?? '').not.toContain('xxxxxxxxxxxxxxxxxxxx');
    engine.__resetGenesisDataForTests();
  });

  it('round-trips an exported workspace through import', async () => {
    fake = installFakeWindow();
    const engine = await importEngine();
    await engine.initializeGenesisData();

    const id = await engine.createNode(LEDGER, { 'Employee Name': 'Round Trip' });
    const exported = await engine.exportWorkspace();
    await engine.resetToSeed();
    expect((await engine.getNodes(LEDGER)).some((row) => row.id === id)).toBe(false);

    await engine.importWorkspace(JSON.stringify(exported));
    const restored = (await engine.getNodes(LEDGER)).find((row) => row.id === id);
    expect(restored?.fieldValues['Employee Name']).toBe('Round Trip');
    engine.__resetGenesisDataForTests();
  });

  it('rejects an import with prototype-pollution keys', async () => {
    fake = installFakeWindow();
    const engine = await importEngine();
    await engine.initializeGenesisData();
    const payload = `{"spaceId":"${SPACE_ID}","version":1,"seedGeneratedAt":"","updatedAt":"","projects":{"${LEDGER}":[{"id":"a","parentId":null,"fieldValues":{"__proto__":{"polluted":true}}}]}}`;
    await expect(engine.importWorkspace(payload)).rejects.toThrow(/unsafe/i);
    engine.__resetGenesisDataForTests();
  });
});
