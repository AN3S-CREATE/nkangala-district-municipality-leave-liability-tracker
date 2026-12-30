import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeWindow, type FakeStorage } from './test-storage';

vi.mock('@/lib/local-llm', () => ({
  completeChatCompletion: vi.fn(async () => 'MOCKED AI SUMMARY'),
  streamChatCompletion: vi.fn(),
}));

import { completeChatCompletion } from '@/lib/local-llm';
import {
  clearOutbox,
  listOutbox,
  registerLocalAutomationRuntime,
  runFlow,
  submitForm,
} from '@/lib/local-automations';
import { __resetGenesisDataForTests, getNodes, updateNode } from '@/lib/genesis-data/client';
import { AUDIT_FLOW_ID } from '@/config/projects';

const AUDIT_LOG = 'fmH5r52F8bTY4Qob';
const DOCUMENTS = 'QWkTPc73ww2C8JDp';
const KNOWLEDGE = 'KYSzCgTcurCdkYoE';
const DIGEST_FLOW = '01KWQDG8ZSJCNA8YT57B50G66H';

let fake: FakeStorage | null = null;

beforeEach(() => {
  fake = installFakeWindow();
  __resetGenesisDataForTests();
  clearOutbox();
  vi.mocked(completeChatCompletion).mockClear();
  vi.mocked(completeChatCompletion).mockResolvedValue('MOCKED AI SUMMARY');
});

afterEach(() => {
  fake?.restore();
  fake = null;
});

function lastPrompt(): string {
  const calls = vi.mocked(completeChatCompletion).mock.calls;
  const messages = calls[calls.length - 1]?.[0] ?? [];
  return messages.map((message) => message.content).join('\n');
}

describe('local automation runtime', () => {
  it('runs the ZAR audit flow: creates the audit row and attaches the AI summary', async () => {
    const before = (await getNodes(AUDIT_LOG)).length;
    await runFlow(AUDIT_FLOW_ID, {
      totalLiability: 12345.67,
      employeesCount: 1,
      criticalCount: 0,
      topFiveJson: '[{"name":"A"}]',
      auditDate: '2026-12-23',
    });

    const after = await getNodes(AUDIT_LOG);
    expect(after.length).toBe(before + 1);
    const created = after[after.length - 1];
    expect(created.fieldValues['Total Liability ZAR']).toBe('12345.67');
    expect(created.fieldValues['@totl2']).toBe('12345.67');
    expect(created.fieldValues['/attributes/@totl2']).toBe('12345.67');
    expect(created.fieldValues.Summary).toBe('MOCKED AI SUMMARY');
    expect(lastPrompt()).toContain('Total Liability: R12345.67');
  });

  it('runs the weekly digest flow against local data and queues the email locally', async () => {
    await runFlow(DIGEST_FLOW, {});

    const outbox = listOutbox();
    expect(outbox).toHaveLength(1);
    expect(outbox[0].recipientEmail).toBe("vanzylr@nkangaladm.gov.za");
    expect(outbox[0].body).toBe('MOCKED AI SUMMARY');
    expect(lastPrompt()).toContain('Employee Leave Ledger');
  });

  it('fires a data-triggered automation after a matching field update', async () => {
    registerLocalAutomationRuntime();
    const documents = await getNodes(DOCUMENTS);
    const target = documents.find((row) => row.fieldValues['/attributes/@st4us'] != null) ?? documents[0];
    const before = (await getNodes(KNOWLEDGE)).length;

    await updateNode(DOCUMENTS, target.id, { Status: 'final' });

    await vi.waitFor(
      async () => {
        expect((await getNodes(KNOWLEDGE)).length).toBe(before + 1);
      },
      { timeout: 4000 },
    );
  });

  it('rejects unknown flow ids', async () => {
    await expect(runFlow('missing-flow')).rejects.toThrow(/not found/i);
    await expect(submitForm('missing-form', {})).rejects.toThrow(/not found/i);
    await expect(runFlow('')).rejects.toThrow(/cannot be empty/i);
  });

  it('rejects prototype-pollution payloads before executing anything', async () => {
    const polluted = JSON.parse('{"__proto__":{"admin":true}}') as Record<string, unknown>;
    await expect(runFlow(AUDIT_FLOW_ID, polluted)).rejects.toThrow(/unsafe/i);
    expect(completeChatCompletion).not.toHaveBeenCalled();
  });
});
