# Standalone migration notes

This app was converted from a Taskade Genesis workspace export into a fully
local Vite + React 18 application. Nothing in the runtime path talks to
Taskade, a CDN, or any non-loopback host by default.

## Source export

| Input | Location | Consumed by |
|---|---|---|
| Workspace descriptor | `manifest.json` | `scripts/seed-from-export.ts` |
| Project trees (fields + rows) | `projects/*.json` | seeder → `src/data/seed.json` |
| Agent definitions | `agents/*.json` | seeder → `src/data/agents.json` |
| Automation definitions | `automations/*.json` | seeder → `src/data/automations.json` |
| Media assets | `media/<uuid>/metadata.json` + binaries | seeder → `public/media/` + `src/data/media-map.json` |

The raw export folders are never modified.

## Generated artifacts

Run `npm run seed` (idempotent) to regenerate:

- `src/data/seed.json` - project schemas and Tri-Key rows
- `src/data/agents.json` - agent personas/starters/knowledge project ids
- `src/data/automations.json` - local flow definitions (cloud URLs rewritten)
- `src/data/media-map.json` - `space-files/<uuid>` → `/media/<file>`
- `src/data/migration-manifest.json` - counts, decisions, collisions,
  quarantined files and warnings
- `public/media/*` - localized media

`npm run seed:dry` prints the discovery inventory without writing.

### Decisions recorded by the seeder

- `PQ3SKTJwiQi66Ksm` is a `TASKS.md` build log (no database fields) and is
  skipped; `oQdvzJ6cBkCPCasG` is schemaless but is a real knowledge base and
  is retained as free-text rows.
- Media with the same name but different content is stored with a uuid prefix
  (`4b15c3e0-NKANGALA District Municipality.png`); identical content is
  deduplicated.
- `media/31665c8d-...` has a `metadata.json` but no binary sibling - warned and
  skipped without aborting.
- Referenced-but-missing project ids would be initialized as empty tables
  (ASM-01); none are missing in this export.

## Replaced platform pieces

| Original | Replacement |
|---|---|
| `/api/taskade/*` gateway | `src/lib/genesis-data/client.ts` (IndexedDB + memory + localStorage) |
| Taskade flows | `src/lib/genesis-flows/client.ts`, `src/lib/local-automations.ts` |
| `@taskade/genesis-client` | `src/lib/genesis-client-shim.ts` (Vite/TS alias) |
| `@taskade/parade-shared` types | local interfaces in `src/lib/genesis.tsx` |
| OIDC (`react-oidc-context`) | `src/lib/genesis-auth.tsx` (offline operator profile) |
| Taskade agent chat | `src/lib/local-chat.ts` + `FloatingAgentChat.tsx` |
| CDN shiki languages / mermaid | local plaintext highlighter + SVG source preview |

## Runtime guarantees

- **Tri-Key fields**: every value is readable as `@fieldId`,
  `/attributes/@fieldId` and the display name.
- **Persistence**: IndexedDB `genesis:idb:<spaceId>` is primary; the
  localStorage mirror `genesis:local:db:<spaceId>` is written only while the
  payload is ≤ 4 MB (quota errors are caught and logged).
- **Local LLM**: Ollama/LM Studio via an OpenAI-compatible endpoint, 15 s
  connection timeout, no automatic POST retries, automatic offline
  data-grounded fallback.
- **Egress**: only `localhost`, `127.0.0.1` and `::1` by default; anything else
  needs the Settings opt-in.
- **Secrets**: `{{secret}}` resolves from `VITE_SECRET_<ALIAS>` or the Settings
  vault; values are never logged or written to seed data.

## Verification

```bash
cd apps/default
npm install
npm run seed
npm run typecheck
npm run build

# from the repo root
npm test
npm run check:syntax

# no cloud references in runtime source
rg "(/api/taskade|files\.taskade\.com)" apps/default/src
```

## Known limitations

- Scheduled automations do not fire in the background while the app is
  closed; use the Settings → Flows manual triggers.
- The email action writes to a local outbox instead of sending mail.
- The exported ledger project currently contains only its header row, so the
  ledger starts empty until employees are added or imported.
