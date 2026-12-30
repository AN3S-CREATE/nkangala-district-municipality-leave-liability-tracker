import { useMemo } from 'react';
import { AlertTriangle, type LucideIcon, WifiOff } from 'lucide-react';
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
import { Suggestions, Suggestion } from '@/components/ai-elements/suggestion';
import { findWorkspaceAgent, useLocalAgentChat } from '@/lib/local-chat';

export interface AgentChatConfig {
  agentId: string;
  agentName: string;
  description: string;
  starters: string[];
  icon: LucideIcon;
}

/**
 * Generic local agent chat body, reused by every chat panel in the app.
 * Streams from Ollama/LM Studio when available, otherwise answers from the
 * local workspace data with the offline responder.
 */
export function AgentChatBody({ config }: { config: AgentChatConfig }) {
  const agent = useMemo(() => {
    const found = findWorkspaceAgent(config.agentId);
    return (
      found ?? {
        id: config.agentId,
        name: config.agentName,
        description: config.description,
        introduction: config.description,
        conversationStarters: config.starters.map((text) => ({ id: text, text, prompt: text })),
        knowledgeProjectIds: [],
      }
    );
  }, [config]);

  const chat = useLocalAgentChat(agent);
  const Icon = config.icon;

  return (
    <div className="flex h-full flex-col">
      <Conversation className="flex-1">
        <ConversationContent>
          {chat.messages.length === 0 ? (
            <ConversationEmptyState
              title={config.agentName}
              description={config.description}
              icon={<Icon className="size-6" aria-hidden />}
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
      ) : chat.error != null ? (
        <p role="alert" className="text-destructive mx-3 mb-1 flex items-start gap-1.5 text-xs">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
          {chat.error}
        </p>
      ) : null}

      {chat.messages.length === 0 ? (
        <Suggestions className="px-3 pb-2">
          {config.starters.map((starter) => (
            <Suggestion
              key={starter}
              suggestion={starter}
              onClick={(text) => void chat.send(text)}
              disabled={chat.busy}
            />
          ))}
        </Suggestions>
      ) : null}

      <PromptInput
        onSubmit={({ text }) => {
          void chat.send(text ?? '');
        }}
        className="border-t p-2"
      >
        <PromptInputTextarea placeholder={`Ask the ${config.agentName}…`} disabled={chat.busy} />
        <PromptInputFooter>
          <PromptInputSubmit status={chat.status} disabled={chat.busy} onStop={chat.stop} />
        </PromptInputFooter>
      </PromptInput>
    </div>
  );
}
