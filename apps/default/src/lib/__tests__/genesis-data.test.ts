import { beforeEach, describe, expect, it } from 'vitest';
import {
  __resetGenesisDataForTests,
  createNode,
  deleteNode,
  getNodes,
  updateNode,
} from '@/lib/genesis-data/client';
import { LEDGER_PROJECT_ID } from '@/config/projects';

/**
 * The local Tri-Key engine runs in memory under Node (no IndexedDB or
 * localStorage), so these tests exercise the same mirroring and CRUD contract
 * the browser uses without touching any persistent store.
 */
beforeEach(() => {
  __resetGenesisDataForTests();
});

describe('genesis-data local engine', () => {
  it('hydrates project rows from the seed bundle', async () => {
    const rows = await getNodes(LEDGER_PROJECT_ID);
    expect(rows.length).toBeGreaterThan(0);
  });

  it('returns an empty table for unknown project ids', async () => {
    await expect(getNodes('unknown-project')).resolves.toEqual([]);
  });

  it('mirrors created fields under field id, attribute path and display name', async () => {
    const id = await createNode(LEDGER_PROJECT_ID, {
      '/text': 'Test Operator',
      'Employee Name': 'Test Operator',
      'Liability Status': 'crit',
      'Provisioning Liability ZAR': '1234.50',
    });
    const row = (await getNodes(LEDGER_PROJECT_ID)).find((entry) => entry.id === id);
    expect(row).toBeDefined();
    expect(row?.fieldValues['@nam3x']).toBe('Test Operator');
    expect(row?.fieldValues['/attributes/@nam3x']).toBe('Test Operator');
    expect(row?.fieldValues['Employee Name']).toBe('Test Operator');
    expect(row?.fieldValues['@sts9h']).toBe('crit');
    expect(row?.fieldValues['Liability Status']).toBe('crit');
    expect(row?.fieldValues.Name).toBe('Test Operator');
  });

  it('updates partial fields and deletes rows', async () => {
    const id = await createNode(LEDGER_PROJECT_ID, { 'Employee Name': 'Before' });
    await updateNode(LEDGER_PROJECT_ID, id, { 'Employee Name': 'After' });
    let row = (await getNodes(LEDGER_PROJECT_ID)).find((entry) => entry.id === id);
    expect(row?.fieldValues['@nam3x']).toBe('After');
    expect(row?.fieldValues['Employee Name']).toBe('After');

    await deleteNode(LEDGER_PROJECT_ID, id);
    row = (await getNodes(LEDGER_PROJECT_ID)).find((entry) => entry.id === id);
    expect(row).toBeUndefined();
  });

  it('rejects prototype-pollution field keys', async () => {
    const id = await createNode(LEDGER_PROJECT_ID, { 'Employee Name': 'Guard' });
    const polluted = JSON.parse('{"__proto__":{"admin":true}}') as Record<string, string>;
    await expect(updateNode(LEDGER_PROJECT_ID, id, polluted)).rejects.toThrow(/unsafe/i);
  });

  it('rejects empty project or node ids', async () => {
    await expect(getNodes('')).rejects.toThrow(/cannot be empty/i);
    await expect(updateNode(LEDGER_PROJECT_ID, '', { Name: 'x' })).rejects.toThrow(/cannot be empty/i);
  });
});
