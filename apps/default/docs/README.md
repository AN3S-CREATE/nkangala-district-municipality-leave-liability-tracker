# Docs index

Focused chapters - read only what the task needs. The comprehensive
single-file guide is `HOW_TO_USE.md`; the agent quick contract is the
package-root `AGENTS.md`.

| Chapter | Covers |
|---|---|
| [01_data_layer.md](./01_data_layer.md) | Local Tri-Key data engine (`@/lib/genesis-data`), field-name vs field-path keys, local flows (`@/lib/genesis-flows`), secret proxy shim |
| [02_theming.md](./02_theming.md) | CSS variable tokens, dark mode, ThemeProvider contract, chart vars, editor theme bridge |
| [03_routing_pages.md](./03_routing_pages.md) | App shell / navigation pattern, file organization |
| [04_agent_chat.md](./04_agent_chat.md) | FloatingAgentChat, local LLM endpoint, offline responder, context trust boundary |
| [05_deployment_publish.md](./05_deployment_publish.md) | Historical: preview vs published runtime differences, error boundary, relative paths |
| [MIGRATION.md](./MIGRATION.md) | Export → standalone migration: generated artifacts, replaced platform pieces, decisions, verification |

Component references live next to the code: `src/components/README.md` (map),
`src/components/blocks/README.md` (block props + adapters).
