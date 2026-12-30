'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { Bot, MessageCircle, WifiOff, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';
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
import { cn } from '@/lib/utils';
import { getWorkspaceAgents, useLocalAgentChat } from '@/lib/local-chat';

export interface FloatingAgentChatProps {
  /** Initial agent id from src/data/agents.json. */
  agentId?: string;
  /** Header + launcher label. */
  title?: string;
  /** Kept for API compatibility; the local chat never opens a hosted page. */
  publicAgentId?: string;
  /** Chart-token accent index (kept for API compatibility). */
  accent?: 1 | 2 | 3 | 4 | 5;
  suggestions?: readonly string[];
  placeholder?: string;
  defaultOpen?: boolean;
  className?: string;
}

/**
 * FloatingAgentChat - local multi-agent chat.
 *
 * The header dropdown switches between every agent exported from the local
 * workspace. Replies stream from Ollama/LM Studio when available and fall
 * back automatically to the Offline Data-Grounded Responder.
 */
export function FloatingAgentChat({
  agentId,
  title = 'NKANGALA Assistant',
  suggestions,
  placeholder,
  defaultOpen = false,
  className,
}: FloatingAgentChatProps) {
  const agents = useMemo(() => getWorkspaceAgents(), []);
  const [open, setOpen] = useState(defaultOpen);
  const [activeAgentId, setActiveAgentId] = useState<string>(() => {
    if (agentId != null && agents.some((agent) => agent.id === agentId)) return agentId;
    return agents[0]?.id ?? '';
  });

  useEffect(() => {
    if (agentId != null && agents.some((agent) => agent.id === agentId)) {
      setActiveAgentId(agentId);
    }
  }, [agentId, agents]);

  const activeAgent = agents.find((agent) => agent.id === activeAgentId) ?? agents[0];
  const chat = useLocalAgentChat(activeAgent);

  const starterSuggestions =
    suggestions ??
    activeAgent?.conversationStarters.slice(0, 3).map((starter) => starter.text) ??
    [];

  return (
    <>
      <AnimatePresence>
        {open ? (
          <>
            <div
              className="bg-foreground/20 fixed inset-0 z-40 sm:hidden"
              onClick={() => setOpen(false)}
              aria-hidden
            />
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 16 }}
              className={cn(
                'fixed inset-0 z-50 h-full w-full sm:inset-auto sm:bottom-6 sm:right-6 sm:h-[620px] sm:w-[420px]',
                className,
              )}
            >
              <div className="bg-card text-card-foreground flex h-full flex-col overflow-hidden border shadow-lg sm:rounded-xl">
                <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <Bot className="text-muted-foreground size-4 shrink-0" aria-hidden />
                    <div className="min-w-0">
                      <p className="text-foreground truncate text-sm font-semibold">{title}</p>
                      <p className="text-muted-foreground truncate text-xs">
                        {activeAgent?.name ?? 'No agents exported'}
                      </p>
                    </div>
                  </div>
                  <Button variant="ghost" size="icon" onClick={() => setOpen(false)} aria-label="Close chat">
                    <X className="size-4" aria-hidden />
                  </Button>
                </div>

                <div className="border-b px-4 py-2">
                  <label className="text-muted-foreground mb-1 block text-xs font-medium" htmlFor="agent-switcher">
                    Agent
                  </label>
                  <select
                    id="agent-switcher"
                    value={activeAgentId}
                    onChange={(event) => {
                      chat.reset();
                      setActiveAgentId(event.target.value);
                    }}
                    className="border-input bg-background text-foreground focus-visible:ring-ring w-full rounded-md border px-2 py-1.5 text-sm focus-visible:outline-none focus-visible:ring-2"
                  >
                    {agents.map((agent) => (
                      <option key={agent.id} value={agent.id}>
                        {agent.name}
                      </option>
                    ))}
                  </select>
                </div>

                <Conversation className="flex-1">
                  <ConversationContent>
                    {chat.messages.length === 0 ? (
                      <ConversationEmptyState
                        title={activeAgent?.name ?? 'Local assistant'}
                        description={
                          activeAgent?.introduction ||
                          'Ask about the leave ledger, documents, or municipal leave policy.'
                        }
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
                    Offline answer (no local model connected). Configure one in Settings &gt; Local AI.
                  </p>
                ) : null}

                {chat.messages.length === 0 && starterSuggestions.length > 0 ? (
                  <div className="px-3 pb-2">
                    <Suggestions>
                      {starterSuggestions.map((suggestion) => (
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

                <div className="border-t p-2">
                  <PromptInput onSubmit={({ text }) => void chat.send(text ?? '')}>
                    <PromptInputTextarea
                      placeholder={placeholder ?? `Ask ${activeAgent?.name ?? 'the assistant'}…`}
                      disabled={chat.busy || activeAgent == null}
                    />
                    <PromptInputFooter>
                      <PromptInputSubmit status={chat.status} onStop={chat.stop} disabled={activeAgent == null} />
                    </PromptInputFooter>
                  </PromptInput>
                </div>
              </div>
            </motion.div>
          </>
        ) : null}
      </AnimatePresence>

      {!open ? (
        <Button
          onClick={() => setOpen(true)}
          aria-label={`Open ${title}`}
          className="bg-primary text-primary-foreground fixed bottom-6 right-6 z-50 size-14 rounded-full shadow-lg"
        >
          <MessageCircle className="size-6" aria-hidden />
        </Button>
      ) : null}
    </>
  );
}
