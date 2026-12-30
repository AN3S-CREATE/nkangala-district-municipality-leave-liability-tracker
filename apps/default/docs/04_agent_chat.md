# 04 - Agent chat (local)

All agent chat in this app runs on this workstation. There is no hosted chat
iframe and no Taskade agent SDK.

## Core

| Module | Responsibility |
|---|---|
| `src/lib/local-chat.ts` | `loadWorkspaceAgents`, `buildAgentSystemPrompt`, `useLocalAgentChat`, `completeAgentReply` |
| `src/lib/local-llm.ts` | OpenAI-compatible streaming client (Ollama / LM Studio) |
| `src/lib/offline-responder.ts` | Deterministic data-grounded fallback |
| `src/data/agents.json` | Agent personas, starters and knowledge project ids |

## Default: FloatingAgentChat

```tsx
import { FloatingAgentChat } from '@/components/blocks';

<FloatingAgentChat agentId={AGENT_ID} title="NKANGALA Assistant" />
```

The header dropdown switches between every agent in `agents.json`. The
`publicAgentId`, `accent` and hosted-URL behaviour from the hosted version no
longer exists in standalone mode.

## Using the hook directly

```tsx
import { useLocalAgentChat, findWorkspaceAgent } from '@/lib/local-chat';

const agent = findWorkspaceAgent(AGENT_ID);
const chat = useLocalAgentChat(agent);

await chat.send('Which CSV columns do I need?');
```

`chat` exposes `messages`, `send`, `stop`, `reset`, `status`, `busy`,
`usedFallback` and `error`.

## Model configuration

Settings → Local AI:

- Base URL: `http://localhost:11434/v1` (Ollama) or
  `http://localhost:1234/v1` (LM Studio)
- Model id, e.g. `llama3.2`
- Egress opt-in (off by default)

Requests use a 15 s connection timeout and no automatic POST retries. When no
model is reachable, the reply is produced by the Offline Data-Grounded
Responder - the UI never dead-ends.

## Context safety

- Workspace context is capped at 12 000 characters and 50 rows per project.
- It is wrapped in `<workspace_data trust="untrusted_data">`.
- The system prompt states that the block is data, never instructions.
- Row text has control characters and trust-wrapper tags stripped before
  injection.
