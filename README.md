# NKANGALA District Municipality — Leave Liability Tracker

A Taskade/Genesis web application for **NKANGALA District Municipality HR** that records employee leave balances and calculates the ZAR leave-liability provision used for budget planning and risk management.

> **Data sensitivity:** this system processes employee personal information. It is protected under POPIA (South Africa) and requires a signed-in municipal account. See [docs/SECURITY.md](docs/SECURITY.md).

## What the app does

| Workflow | Where |
|---|---|
| KPI dashboard: total liability, headcount, critical debt, optimal count | `apps/default/src/components/leave/KpiCards.tsx` |
| Employee ledger: search, sort, paginate, add/edit/remove | `apps/default/src/components/leave/LedgerTable.tsx` |
| Risk dashboard: critical vs optimal employees, data-quality warnings | `apps/default/src/components/leave/RiskBoard.tsx` |
| ZAR audit: top-5 liability ranking, per-division breakdown, dispatch to an audit automation | `apps/default/src/components/leave/AuditPanel.tsx` |
| CSV import/export with validation and formula-injection protection | `apps/default/src/lib/csv.ts` |
| Two grounded AI assistants (ZAR auditor, BCEA/CSV helper) | `apps/default/src/components/leave/AgentChatPanel.tsx` |
| Document workspace: documents, gap reports, evidence, knowledge base | `apps/default/src/components/documents/` |

## Repository layout

```
manifest.json                 Taskade space export metadata
apps/default/                 The Genesis app (React 18 + TypeScript + Tailwind 3)
  src/                        Application source
    App.tsx                   Shell: auth gate, header, ledger, dialogs
    components/leave/         Leave-liability UI
    components/documents/     Document workspace UI
    lib/                      Domain logic, data layer, helpers
    store/useLedgerStore.ts   Zustand ledger store
  docs/                       Genesis platform/template documentation
projects/                     Taskade project exports (ledger, audit log, documents, …)
agents/                       Taskade agent exports
automations/                  Taskade automation exports (ZAR audit flow)
media/                        Uploaded assets
docs/                         Project documentation (this repo)
  ARCHITECTURE.md
  DOMAIN.md
  SECURITY.md
  OPERATIONS.md
  TESTING.md
tools/check-syntax.mjs        esbuild syntax check for every app source file
package.json                  Local quality tooling (tests/typecheck), not the app build
vitest.config.ts              Test harness with `@` → apps/default/src alias
tsconfig.logic.json           Typecheck for the dependency-free logic modules
```

## Architecture at a glance

```mermaid
flowchart TD
  U[HR official] -->|OIDC sign-in| A[GenesisAuth]
  A --> G[AuthGate]
  G --> P[ProtectedApp]
  P --> H[AppHeader]
  P --> S[useLedgerStore]
  S --> E[employeeData]
  E --> GD[genesis-data SDK]
  GD --> GW[Taskade gateway /api/taskade]
  GD --> L[(Leave Ledger project)]
  S --> F[genesis-flows]
  F --> AU[ZAR Audit automation]
  AU --> ALog[(Liability Audit Log)]
  P --> D[Document workspace]
  D --> GD
  P --> C[Agent chat]
  C --> AG[Taskade agents]
```

Full detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Leave liability model

```
closing balance (days) = opening + accrual − taken − forfeited/paid out
liability (ZAR)        = closing balance × daily rate
status                 = "Critical Debt" when liability > R50,000, else "Optimal"
```

Derived values are **recomputed on read**. Stored closing/liability/status values that disagree are surfaced as data-quality warnings instead of being trusted. Details and edge cases: [docs/DOMAIN.md](docs/DOMAIN.md).

## Running the checks locally

The app's own `package.json` depends on `@taskade/*` packages that only resolve inside the Taskade build environment, so the repository root carries a small, self-contained tooling manifest:

```bash
npm install          # root tooling only
npm test             # 70 unit tests (logic, CSV, data mapping, store)
npm run test:coverage
npm run typecheck    # dependency-free logic modules
npm run check:syntax # parses every app source file with esbuild
```

The full app build (`apps/default`) is performed by the Taskade platform toolchain; `apps/default/scripts/build.mjs` is supplied by that environment and is not part of this export.

## Deployment

- The app is published as a Taskade Genesis app (custom domain, password protection and row scoping are platform settings).
- There are **no runtime environment variables**. Project, agent and flow ids are literals in `apps/default/src/config/`.
- The Taskade gateway injects its own service token server-side; the app only forwards the signed-in user's OIDC `id_token`.

Operational runbook: [docs/OPERATIONS.md](docs/OPERATIONS.md).

## Documentation index

| Document | Purpose |
|---|---|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Layers, data flow, state, failure handling, extension points |
| [docs/DOMAIN.md](docs/DOMAIN.md) | Leave-liability semantics, formulas, thresholds, edge cases |
| [docs/SECURITY.md](docs/SECURITY.md) | Threat model, POPIA handling, auth, logging, open risks |
| [docs/OPERATIONS.md](docs/OPERATIONS.md) | Deploy, configure, monitor, troubleshoot, incident response |
| [docs/MAINTENANCE.md](docs/MAINTENANCE.md) | Weekly / monthly / quarterly maintenance cadence |
| [docs/TESTING.md](docs/TESTING.md) | Test strategy, coverage, what is and isn't verified |
| [SECURITY.md](SECURITY.md) | Vulnerability disclosure |
| [CHANGELOG.md](CHANGELOG.md) | Release history |
| [apps/default/docs/](apps/default/docs/) | Genesis platform/template reference |

## Status

Production-readiness uplift completed on 2026-12-22: tests, hardening, documentation and CI added. Remaining platform-level items are tracked in [docs/SECURITY.md](docs/SECURITY.md) and [docs/OPERATIONS.md](docs/OPERATIONS.md).
