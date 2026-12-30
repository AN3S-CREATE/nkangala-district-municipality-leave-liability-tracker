# Changelog

All notable changes to the NKANGALA Leave Liability Tracker are documented here.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versioning follows the platform release.

## [Unreleased]

### Added
- `docs/MAINTENANCE.md`: weekly / monthly / quarterly / on-policy-change cadence with owners and evidence.
- Pull-request template enforcing the every-change gate and the personal-data check.
- Scheduled **Dependency audit** workflow (weekly `npm audit --audit-level=high`).
- `apps/default/scripts/seed-from-export.ts`: idempotent export → local data/media migration with `--dry-run`, quarantine handling and `migration-manifest.json`.
- Local Settings control panel (LLM endpoint/model, egress opt-in, workspace export/import/reset, manual flow triggers, operator profiles, secret vault).
- `apps/default/docs/MIGRATION.md` documenting the standalone migration.
- Expanded the test suite from 72 to 128 tests: storage fallbacks (localStorage hydration, quota, >4 MB cap, import/export), settings, secret vault, bounded egress/URL transform, client shim, local chat, local LLM, local automations and seed-contract invariants.

### Changed
- The app is now a self-contained offline Vite + React 18 application: no Taskade gateway (`/api/taskade/*`), no `@taskade/*` packages, no OIDC dependency and no CDN assets (fonts, shiki languages, mermaid).
- Data access runs through the local Tri-Key engine (`src/lib/genesis-data`): IndexedDB primary, in-memory cache, localStorage mirror capped at 4 MB, seeded from `src/data/seed.json`.
- Automations execute locally (`src/lib/local-automations.ts`); the email action writes to a local outbox.
- Auth is an offline single-tenant operator profile (`GenesisAuth` + `useAuth`), with optional multi-profile switching.
- Agent chat runs against Ollama/LM Studio with a 15 s connection timeout and an automatic offline data-grounded fallback.
- Invoice blocks default to ZAR (`en-ZA`) formatting.

## [1.0.0] — 2026-12-22

### Added
- Unit-test harness at the repository root (Vitest + esbuild) with **70 tests** and **93% statement coverage** of the core logic, CSV, data-mapping and store modules.
- `npm run typecheck` (dependency-free logic modules) and `npm run check:syntax` (every app source file).
- GitHub Actions CI running typecheck, syntax check and coverage.
- Structured, PII-redacting logger (`src/lib/logger.ts`).
- Gateway transport hardening: 30 s timeout, retries with exponential backoff for idempotent requests only, typed `GatewayError`, caller abort signals.
- POPIA privacy notice dialog and a confirmation step before CSV export.
- Data-quality assessment: stored-vs-recomputed mismatches, negative balances, implausible values, surfaced in the KPI banner and Risk Dashboard.
- Ledger search, sort and pagination; accessible labels throughout.
- Documentation: root `README.md`, `docs/ARCHITECTURE.md`, `docs/DOMAIN.md`, `docs/SECURITY.md`, `docs/OPERATIONS.md`, `docs/TESTING.md`, `SECURITY.md`.

### Changed
- Derived ledger fields (closing balance, liability, status) are now **recomputed from source figures on read** instead of trusted from storage.
- CSV import is stricter: duplicate IDs (file and ledger), numeric range checks, 5 MB/5,000-row caps, per-row error reporting.
- Audit dispatch uses the South African calendar date and refuses empty ledgers or negative net liability.
- Delete confirmation uses an accessible `AlertDialog`; the header's dead search/social controls were removed.
- Colour usage moved to semantic tokens; the top utility bar now uses an AA-contrast foreground; the Google Fonts import is valid CSS again.
- Document panels now read through the authenticated gateway helper instead of four raw `fetch` copies.
- Error messages are mapped to safe user-facing copy; raw details are only shown in preview.

### Fixed
- Stale `fetchAll` responses could overwrite newer data (request token).
- KPI icon backgrounds used runtime-composed Tailwind classes that could fail to generate.
- Invalid dates rendered as "Invalid Date" in document panels.
- Unhandled rejections from chat sends and the employee form.
- Duplicate-import and duplicate-audit races are closed at the data layer, not just the button.

### Known limitations
- Full app build/typecheck requires the Taskade toolchain; browser/e2e tests require a deployed app.
- No server-side monitoring/alerting and no export audit trail (documented in `docs/OPERATIONS.md`).
- POPIA governance items (Information Officer, retention schedule, operator agreements) remain municipality decisions.
