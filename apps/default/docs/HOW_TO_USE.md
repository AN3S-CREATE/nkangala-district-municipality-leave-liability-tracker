# Standalone App Guide (NKANGALA Leave Liability Tracker)

> This app runs **locally/offline** (no Taskade cloud runtime). For the actual
> data/automation contract see [01_data_layer.md](./01_data_layer.md) and
> [04_agent_chat.md](./04_agent_chat.md). For run/build commands see
> [`../README.md`](../README.md). The sections below are generic component/style
> reference; ignore any hosted-runtime assumptions.

## Core Rules

1. **Work ONLY in `src/`** - Create/modify files only under `src/`, never touch files outside
2. **Don't modify `src/main.tsx`** - Entry point is fixed
3. **Start with `src/App.tsx`** - Root component of the application
4. **Use `@/` imports** - `import { cn } from '@/lib/utils'` not relative paths

## File Structure

```
src/
  App.tsx                    # Root component (start here)
  main.tsx                   # Entry point (don't modify)
  index.css                  # Tailwind + CSS variables
  components/ui/             # Base UI components (Button, Dialog, etc.)
  components/ai-elements/    # AI/chat UI primitives
  components/leave/          # Leave-liability domain UI
  components/settings/       # Local settings/secrets panel
  lib/
    genesis-data/            # Local Tri-Key data engine
    genesis-flows/           # Local flow/automation engine
    local-chat.ts            # Local agent chat + offline fallback
    local-llm.ts             # Local OpenAI-compatible LLM client
    local-settings.ts        # Local settings/secrets store
```

## Available Dependencies (actual)

### Core
- react 18.3, react-dom 18.3, typescript 5.4, vite 5.4, tailwindcss 3.4

### UI & Styling
- **@radix-ui/react-*** - Dialog, Select, Switch, Tabs, Tooltip, etc.
- **lucide-react** - Icons
- **framer-motion** / **motion** - Animation
- **next-themes** - Dark mode (ThemeProvider mounted in `src/main.tsx`)
- **tailwind-merge** + **clsx** - `cn()` utility
- **class-variance-authority** - Variant styling

### Forms, State, Data
- **react-hook-form** + **@hookform/resolvers** + **zod** - Forms/validation
- **zustand** - State management
- **recharts** - Charts
- **papaparse** - CSV import/export

### Local AI / Chat UI
- **ai** - AI SDK core types used by local chat plumbing
- **streamdown** (+ plugins) - Markdown rendering
- **@/components/ai-elements/** - Chat UI primitives (conversation/message/prompt)
- **use-stick-to-bottom** - Chat scroll behavior

> Note: this standalone app does **not** use react-router-dom, axios, react-oidc-context, or a hosted agent-chat SDK.

## Authentication / Operator Identity (standalone)

This app runs offline in local mode. `GenesisAuth` (`@/lib/genesis-auth`) provides a local signed-in operator identity (no remote login, no cloud gateway). Use `useAuth()` to read the active local user for row stamping (e.g. Owner ID) and optional local profile filtering.

- No hosted OIDC flow is required.
- Data reads/writes go to the local Tri-Key engine (`src/lib/genesis-data/client.ts`), not a hosted API.
- Secrets are local (Settings > Secrets / `VITE_SECRET_*`) and never embedded in UI code.

## External APIs & secrets (local, bounded)

For a third-party API that requires a key, use `GenesisClient.proxy()` from `@taskade/genesis-client` (local shim: `src/lib/genesis-client-shim.ts`). The raw key is never embedded in UI code.

```ts
import { GenesisClient } from '@taskade/genesis-client';

const client = new GenesisClient({ spaceId: 'local' });

const res = await client.proxy({
  secretAlias: 'openai', // matches VITE_SECRET_OPENAI or a Settings > Secrets entry
  url: 'https://api.openai.com/v1/chat/completions',
  method: 'POST',
  headers: { Authorization: 'Bearer {{secret}}' }, // {{secret}} substituted locally
  body: { model: 'gpt-4o-mini', messages: [{ role: 'user', content: 'Hi' }] },
});
const data = await res.json();
```

- `{{secret}}` is substituted locally from `VITE_SECRET_<ALIAS>` (`.env.local`) or the local Secrets vault (Settings).
- **Bounded egress (default):** non-loopback hosts are blocked unless "Allow external API hosts" is enabled in **Settings > Data**. Loopback (`127.0.0.1`/`localhost`) is allowed for local model servers.
- The local LLM chat uses the configured endpoint/model in **Settings > Local AI** and falls back to a grounded offline responder when no local model is reachable (or when "Enable local AI model" is off).

## Pre-built Components

**Base UI** (`@/components/ui/`) — Button, Dialog, Select, Switch, Tabs, etc.

**AI Elements** (`@/components/ai-elements/`) — Pre-built chat UI components:

- `Conversation`, `ConversationContent`, `ConversationScrollButton` — Scrollable chat container
- `Message`, `MessageContent`, `MessageResponse` — Message bubbles with streaming markdown
- `PromptInput`, `PromptInputTextarea`, `PromptInputFooter`, `PromptInputSubmit` — Chat input form
- `Suggestions`, `Suggestion` — Quick-reply suggestion pills
- `Reasoning`, `ReasoningTrigger`, `ReasoningContent` — Collapsible thinking display
- `CodeBlock` — Syntax-highlighted code with copy button

See `src/lib/local-chat.ts` and `src/components/blocks/agent-chat/FloatingAgentChat.tsx` for the local chat implementation.

Create custom components freely in `src/components/` using Radix UI primitives.

## CSS Design System

Use semantic color classes (automatically supports light/dark mode):

- `bg-background text-foreground` - Page default
- `bg-primary text-primary-foreground` - Primary buttons
- `bg-secondary text-secondary-foreground` - Secondary elements
- `bg-muted text-muted-foreground` - Disabled/subtle
- `bg-accent text-accent-foreground` - Highlights
- `bg-destructive text-destructive-foreground` - Delete/error
- `bg-card text-card-foreground` - Cards
- `border-border` - Borders
- `ring-ring` - Focus rings

## Component Patterns

### TypeScript

- Define explicit Props interfaces for all components
- Use `React.FC<Props>` and function declarations
- Use Zod schemas with `z.infer<typeof schema>` for form types

### Styling

- Use Tailwind utility classes
- Use `cn()` from `@/lib/utils` for conditional classes
- Use semantic color classes for theme consistency

### File Organization

- `src/components/` - Reusable components
- `src/pages/` - Route pages
- `src/hooks/` - Custom hooks
- `src/stores/` - Zustand stores
- `src/lib/` - Utilities

## Key Libraries Usage

### Routing

- This app is currently a single-view app (no react-router-dom dependency). Add routing only if needed.

### State Management

- Use `zustand` with `create<State>()` for global state

### Forms

- Use `react-hook-form` with `useForm()` and `zodResolver()` for validation

### Icons

- Import from `lucide-react`: `import { Home, User, Settings } from 'lucide-react'`

### Dark Mode

- A next-themes `ThemeProvider` (`attribute="class"`, `defaultTheme="dark"`) is already pre-mounted in `src/main.tsx`. Do NOT mount a second provider
- Build theme toggles with the `useTheme()` hook (from `next-themes` or the `@/hooks/use-theme` shim); the theme applies via the `.dark` class

### HTTP / External Calls

- Prefer local/offline data flows. For optional external APIs use `GenesisClient.proxy()` (bounded egress, local secret substitution).

## Summary

Standalone React 18 + TypeScript + Vite + Tailwind app. Work only in `src/`. Use Radix UI primitives, local Tri-Key data/flow engines, and local/offline chat fallback. Keep the app portable and offline-capable by default.
