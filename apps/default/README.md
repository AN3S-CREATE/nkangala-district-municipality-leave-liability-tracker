# NKANGALA Leave Liability Tracker - standalone local app

Self-contained Vite + React 18 app generated from a Taskade Genesis workspace
export. It runs entirely on this workstation: no Taskade servers, no
`@taskade/*` npm packages, no remote CDN assets.

## Requirements

- Node.js >= 20.11.0 (LTS)
- npm
- Optional: Ollama (`http://localhost:11434/v1`) or LM Studio
  (`http://localhost:1234/v1`) for conversational agent answers

## Run (standalone, one command)

Windows (one-click): run `START-LOCAL.cmd` from the repo root (or `apps/default/start-local.cmd`).

Manual:

```bash
cd apps/default
npm install
npm run start        # seed + build + serve on http://127.0.0.1:4173
npm run start:dist   # serve existing ./dist (no rebuild)
```

This is the recommended local/desktop-style run path: it uses only local Node/Vite tooling and serves the built app on loopback.

Optional desktop shell (requires Electron installed separately): after `npm run build`, run `npm run desktop` (uses `npx --no-install electron`; no package install is performed).

### Manual steps

```bash
npm run seed     # idempotent: export -> src/data/*.json + public/media/
npm run dev      # http://127.0.0.1:5173 (dev)
```

Production build / portable output:

```bash
npm run build    # emits ./dist (relative-asset, portable)
npm run serve    # serves ./dist on http://127.0.0.1:4173
```

Quality checks:

```bash
npm run typecheck
npm run smoke:dist   # verifies portable dist/index.html + relative asset refs
npm test             # from the repo root: npm test
```

## Where the data lives

| Layer | Location |
|---|---|
| Seed bundle | `src/data/seed.json` (generated, do not hand-edit) |
| Primary store | IndexedDB database `genesis:idb:<spaceId>` |
| Mirror/fallback | localStorage key `genesis:local:db:<spaceId>` (only while the payload is <= 4 MB) |
| Local media | `public/media/<filename>` |
| Settings/secrets | localStorage `genesis:settings`, `genesis:secrets` |

Every row keeps each field under three keys: `@fieldId`,
`/attributes/@fieldId` and the field's display name (the "Tri-Key" contract).
Read fields with `getFieldValue` / `getFieldNumber` from
`@/lib/genesis-data`.

## Local Settings panel

Open the gear icon in the header:

- **Local AI** - LLM base URL, model id, egress opt-in, connection test.
- **Data** - export/import workspace JSON, two-step reset to seed data, POPIA
  notice.
- **Flows** - manual trigger for every exported automation, local email outbox.
- **Access** - operator profile(s), local secret vault for `{{secret}}`
  placeholders.

## Agent chat

`FloatingAgentChat` (bottom-right) loads every exported agent from
`src/data/agents.json`. It streams from the configured local OpenAI-compatible
endpoint and, when no model is reachable, answers with the deterministic
Offline Data-Grounded Responder over the local workspace rows.

## Offline / egress policy

Only loopback hosts (`localhost`, `127.0.0.1`, `::1`) are reachable by default.
Any other host is blocked unless "Allow external network access" is enabled in
Local Settings. Fonts, syntax highlighting and diagrams are bundled locally -
there are no CDN fetches.

## Re-seeding from a new export

The export descriptor and source folders live at the repository root:
`manifest.json`, `projects/`, `agents/`, `automations/`, `media/`. Replace them
with a new export, then run `npm run seed` again. `npm run seed:dry` prints the
discovery inventory without writing anything. Malformed files are quarantined
in `src/data/migration-manifest.json` instead of aborting the run.

## Privacy (POPIA)

Employee personal information stays in this browser/local disk profile. It is
never uploaded. Export only what you need, restrict workstation access, and
delete CSV/JSON exports when the retention purpose ends. The municipality's
Information Officer owns the official PAIA/POPIA manual and privacy policy.
