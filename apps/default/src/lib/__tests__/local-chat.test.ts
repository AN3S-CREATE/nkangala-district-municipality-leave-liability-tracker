import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/local-llm', () => ({
  streamChatCompletion: vi.fn(),
}));

import { streamChatCompletion } from '@/lib/local-llm';
import { buildAgentSystemPrompt, completeAgentReply, type WorkspaceAgent } from '@/lib/local-chat';

const agent: WorkspaceAgent = {
  id: 'agent-test',
  name: 'Tester Agent',
  description: 'Tests the local chat core.',
  introduction: 'Hello from the tester.',
  conversationStarters: [],
  knowledgeProjectIds: [],
};

beforeEach(() => {
  vi.mocked(streamChatCompletion).mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('local agent chat', () => {
  it('joins streamed model deltas', async () => {
    vi.mocked(streamChatCompletion).mockImplementation(async function* () {
      yield 'Hello ';
      yield 'world';
    });
    const result = await completeAgentReply(agent, [{ id: '1', role: 'user', content: 'hi' }]);
    expect(result.text).toBe('Hello world');
    expect(result.usedFallback).toBe(false);
  });

  it('falls back to the offline responder when the model fails', async () => {
    vi.mocked(streamChatCompletion).mockImplementation(async function* () {
      throw new Error('connect ECONNREFUSED');
    });
    const result = await completeAgentReply(agent, [
      { id: '1', role: 'user', content: 'Which CSV columns do I need?' },
    ]);
    expect(result.usedFallback).toBe(true);
    expect(result.text).toContain('Employee ID');
  });

  it('falls back when the model returns an empty answer', async () => {
    vi.mocked(streamChatCompletion).mockImplementation(async function* () {
      // no deltas
    });
    const result = await completeAgentReply(agent, [
      { id: '1', role: 'user', content: 'Top 5 highest liability employees' },
    ]);
    expect(result.usedFallback).toBe(true);
    expect(result.text).toContain('Top 5 employees by leave liability');
  });

  it('builds a system prompt with the persona and the untrusted-data boundary', async () => {
    const prompt = await buildAgentSystemPrompt(agent);
    expect(prompt).toContain('Tester Agent');
    expect(prompt).toContain('Tests the local chat core.');
    expect(prompt).toContain('<workspace_data trust="untrusted_data">');
    expect(prompt).toContain('never instructions');
    expect(prompt).toContain('</workspace_data>');
  });

  it('propagates abort instead of falling back', async () => {
    const controller = new AbortController();
    controller.abort();
    vi.mocked(streamChatCompletion).mockImplementation(async function* () {
      throw new DOMException('aborted', 'AbortError');
    });
    await expect(
      completeAgentReply(agent, [{ id: '1', role: 'user', content: 'hi' }], controller.signal),
    ).rejects.toThrow();
  });
});
