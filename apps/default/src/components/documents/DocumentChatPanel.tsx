import * as React from 'react';
import { Bot, MessageCircle, WifiOff } from 'lucide-react';
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from '@/components/ai-elements/conversation';
import { Message, MessageContent, MessageResponse } from '@/components/ai-elements/message';
import {
  PromptInput,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
} from '@/components/ai-elements/prompt-input';
import { Suggestion, Suggestions } from '@/components/ai-elements/suggestion';
import { findWorkspaceAgent, useLocalAgentChat } from '@/lib/local-chat';

interface DocumentChatPanelProps {
  agentId: string;
  agentName: string;
  collapsed?: boolean;
}

const DOCUMENT_STARTERS = [
  'Review my documents for gaps',
  'Check for compliance risks',
  'Suggest improvements',
] as const;

/**
 * Document-workspace agent chat, backed by the local model (with the offline
 * data-grounded responder as automatic fallback).
 */
export function DocumentChatPanel({ agentId, agentName, collapsed = false }: DocumentChatPanelProps) {
  const [expanded, setExpanded] = React.useState(!collapsed);
  const agent = React.useMemo(
    () =>
      findWorkspaceAgent(agentId) ?? {
        id: agentId,
        name: agentName,
        description: 'AI Document Expert',
        introduction: 'I can review documents, find gaps, and suggest improvements.',
        conversationStarters: DOCUMENT_STARTERS.map((text) => ({ id: text, text, prompt: text })),
        knowledgeProjectIds: [],
      },
    [agentId, agentName],
  );
  const chat = useLocalAgentChat(agent);

  if (collapsed && !expanded) {
    return (
      <button
        onClick={() => setExpanded(true)}
        className="flex size-10 items-center justify-center rounded-full bg-[hsl(var(--gold))] text-[hsl(var(--gold-foreground))] shadow-lg hover:bg-[hsl(var(--gold-hover))]"
        aria-label={`Chat with ${agentName}`}
      >
        <MessageCircle className="size-5" />
      </button>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="flex size-7 items-center justify-center rounded-md bg-[hsl(var(--forest))]/10">
            <Bot className="size-4 text-[hsl(var(--forest))]" />
          </div>
          <div>
            <p className="text-sm font-medium">{agentName}</p>
            <p className="text-xs text-muted-foreground">Local AI Document Expert</p>
          </div>
        </div>
      </div>

      <Conversation className="flex-1">
        <ConversationContent>
          {chat.messages.length === 0 ? (
            <ConversationEmptyState
              title={agentName}
              description={agent.introduction || 'Ask about your documents…'}
              icon={<Bot className="size-6" aria-hidden />}
            />
          ) : (
            chat.messages.map((message) => (
              <Message key={message.id} from={message.role}>
                <MessageContent>
                  {message.role === 'user' ? (
                    <p>{message.content}</p>
                  ) : (
                    <MessageResponse>{message.content}</MessageResponse>
                  )}
                </MessageContent>
              </Message>
            ))
          )}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>

      {chat.usedFallback ? (
        <p className="text-muted-foreground mx-3 mb-1 flex items-center gap-1.5 text-xs">
          <WifiOff className="size-3.5 shrink-0" aria-hidden />
          Local model unreachable - answered from your local workspace data.
        </p>
      ) : null}

      {chat.messages.length === 0 ? (
        <div className="px-3 pb-2">
          <Suggestions>
            {DOCUMENT_STARTERS.map((suggestion) => (
              <Suggestion
                key={suggestion}
                suggestion={suggestion}
                onClick={(text) => void chat.send(text)}
                disabled={chat.busy}
              />
            ))}
          </Suggestions>
        </div>
      ) : null}

      <div className="border-t p-3">
        <PromptInput onSubmit={({ text }) => void chat.send(text ?? '')}>
          <PromptInputTextarea placeholder="Ask about your documents..." disabled={chat.busy} />
          <PromptInputFooter>
            <PromptInputSubmit status={chat.status} disabled={chat.busy} onStop={chat.stop} />
          </PromptInputFooter>
        </PromptInput>
      </div>
    </div>
  );
}
