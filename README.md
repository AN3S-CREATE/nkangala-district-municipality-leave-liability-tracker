<div align="center">

<h1>NKANGALA Leave Liability Tracker</h1>

<p><strong>Every day owed, priced in rand.</strong><br>
A ZAR provisioning ledger for municipal leave exposure, built for NKANGALA District Municipality HR.</p>

<p>
  <img alt="React 18.3.1" src="https://img.shields.io/badge/REACT-18.3.1-080a24?style=flat-square&labelColor=03041d&logo=react&logoColor=fb49b6">
  <img alt="TypeScript 5.4.5" src="https://img.shields.io/badge/TYPESCRIPT-5.4.5-250533?style=flat-square&labelColor=03041d&logo=typescript&logoColor=48e1fd">
  <img alt="Tailwind CSS 3.4.17" src="https://img.shields.io/badge/TAILWIND-3.4.17-080a24?style=flat-square&labelColor=03041d&logo=tailwindcss&logoColor=48e1fd">
  <img alt="Taskade Genesis runtime" src="https://img.shields.io/badge/TASKADE-GENESIS-250533?style=flat-square&labelColor=03041d">
  <img alt="128 tests passing" src="https://img.shields.io/badge/TESTS-128%20PASSING-080a24?style=flat-square&labelColor=03041d&logo=vitest&logoColor=f589d7">
  <img alt="93.63% statement coverage" src="https://img.shields.io/badge/COVERAGE-93.63%25-250533?style=flat-square&labelColor=03041d">
  <img alt="POPIA governed" src="https://img.shields.io/badge/POPIA-GOVERNED-080a24?style=flat-square&labelColor=03041d">
</p>

<img src="assets/readme/hero.png" alt="AN3S presents the NKANGALA Leave Liability Tracker: the AN3S wordmark, the municipal name, the headline Leave Liability, and the line Every day owed, priced in rand, over a deep-space starfield with the metrics 7 divisions mapped, R50 000 critical threshold, 72 tests passing, 93.63% statement coverage and POPIA governed by design." width="100%">

<p>
  <a href="#the-vision">Vision</a> &nbsp;·&nbsp;
  <a href="#key-features">Features</a> &nbsp;·&nbsp;
  <a href="#architecture">Architecture</a> &nbsp;·&nbsp;
  <a href="#tech-stack">Stack</a> &nbsp;·&nbsp;
  <a href="#inside-the-experience">Experience</a> &nbsp;·&nbsp;
  <a href="#getting-started">Run it</a> &nbsp;·&nbsp;
  <a href="#development-status">Status</a> &nbsp;·&nbsp;
  <a href="#an3s-design-system">AN3S</a>
</p>

</div>

> **Standalone build (2026-12-23).** The export now builds and runs entirely
> offline from `apps/default` with Vite + React 18, a local Tri-Key data engine
> (IndexedDB / localStorage), localized media and no Taskade servers or
> `@taskade/*` packages. Sections below that describe the original
> Taskade-hosted runtime are historical context; see `apps/default/README.md`
> for the local runbook.

## The Vision

Leave is a promise a municipality keeps long after the work is done. Every unused day is a future cash obligation, and a district's leave book can quietly grow into a liability that dwarfs a budget line. The NKANGALA Leave Liability Tracker makes that obligation visible, per employee and per division, in the currency Finance actually plans with: rand.

The design position is deliberately sharp. One ledger. One recomputed liability figure. One audit trail. The system refuses to trust stored numbers, refuses to hide bad data behind a clean dashboard, and refuses to treat employee personal information casually. What comes out is a provisioning tool HR can operate, Finance can defend and an auditor can follow.

## Overview

| | |
| --- | --- |
| **Product** | Leave-liability provisioning for NKANGALA District Municipality |
| **Built by** | AN3S |
| **Users** | HR leave administrators, a Finance liaison, ICT / platform administrators, and the municipal Information Officer for POPIA oversight |
| **Runtime** | A Taskade Genesis single-page application, published from a Taskade Space (`manifest.json`) |
| **Data home** | The Leave Ledger project, the Liability Audit Log and the document projects inside Taskade |
| **Jurisdiction** | Republic of South Africa; amounts in ZAR |
| **Personal information** | Employee names, staff numbers, divisions, daily rates and leave balances; governed by POPIA |
| **Status** | Production-readiness uplift completed 2026-12-22 |

The value proposition is narrow on purpose: an HR official captures leave figures once, and the system turns them into a defensible ZAR provision, a risk list and an audit entry without asking anyone to trust a spreadsheet formula.

## Key Features

### Ledger operations

- **KPI command bar.** Total liability, headcount, critical-debt count, optimal count and the number of flagged rows, all derived from one summary function (`KpiCards`, `summarize`).
- **Master table.** Search, sort and paginate the ledger, then add, edit or delete an employee through validated dialogs (`LedgerTable`, `EmployeeFormDialog`, `DeleteEmployeeDialog`).
- **Risk dashboard.** Splits critical from optimal employees and lists every data-quality warning attached to a row (`RiskBoard`).
- **CSV import and export.** Header aliases and BOM handling, a 5 MB file and 5,000-row cap, duplicate rejection within the file and against the ledger, per-row error reporting, partial imports, and spreadsheet formula-injection neutralisation on export (`csv.ts`).

### Assurance and data quality

- **Recomputation on read.** Closing balance, liability and status are always recalculated from the source figures; a stored value that disagrees becomes an advisory warning, never the truth.
- **Data-quality rules.** Non-finite numbers, a zero or negative daily rate, negative components, negative balances (legitimate but reviewed), balances outside the −60 to 730-day review window, missing identity fields and stored-versus-recomputed mismatches are all surfaced.
- **Last request wins.** A monotonic request token discards stale ledger reads so a slow earlier response can never overwrite newer data.
- **Overlap guards.** Import and audit check their in-flight flags synchronously in the data layer, closing the double-click race that a disabled button alone cannot.

### Audit and intelligence

- **ZAR audit dispatch.** The top-five liability ranking, a per-division breakdown and the ledger total are sent to the Taskade automation, which logs the raw figures, generates a grounded executive summary and attaches it to the audit entry (`AuditPanel`, `runAudit`).
- **Two grounded assistants.** The *ZAR Liability Auditor* and the *Leave Data & Compliance Helper* (BCEA leave law and CSV filing) answer from configured Taskade agents (`AgentChatPanel`).
- **Document workspace.** Documents, gap reports, evidence and a knowledge base, each read through the authenticated gateway, with a document chat panel (`components/documents/`).

### Security and privacy

- **Mandatory OIDC sign-in.** The auth gate renders loading, error and sign-in states before any ledger or document UI; the `id_token` lives in memory only, never `localStorage`.
- **Owner stamping and row scoping.** The signed-in subject is written to the Owner ID field, and `manifest.json` declares row scoping on `/attributes/@ownr1`. Writes are refused when no subject is available.
- **POPIA by design.** An in-app privacy notice, an explicit confirmation before CSV export, PII-redacting structured logs, and safe user-facing error copy with technical detail kept out of the UI.
- **Gateway hardening.** A 30-second timeout per attempt, retries with exponential backoff and jitter for idempotent GETs only, typed `GatewayError`s and caller abort signals.

## Architecture

```mermaid
flowchart TD
  U["HR official"] -->|OIDC sign-in| A["GenesisAuth"]
  A --> G["AuthGate: loading, error, sign-in"]
  G --> P["ProtectedApp inside ErrorBoundary"]
  P --> H["AppHeader: refresh, privacy notice, sign-out"]
  P --> S["useLedgerStore (zustand)"]
  S --> E["employeeData: field mapping and recompute"]
  E --> GD["genesis-data SDK"]
  GD --> GW["Taskade gateway /api/taskade"]
  GD --> L[("Leave Ledger project")]
  S --> F["genesis-flows"]
  F --> AU["ZAR Audit automation"]
  AU --> ALOG[("Liability Audit Log")]
  P --> D["Document workspace"]
  D --> GD
  P --> C["Agent chat"]
  C --> AG["Taskade agents"]
```

| Layer | Responsibility | Where |
| --- | --- | --- |
| Shell and auth gate | OIDC session states, header, error banner | `src/App.tsx`, `src/components/auth/`, `src/components/layout/` |
| UI | Ledger, KPIs, risk board, audit panel, documents, agent chats | `src/components/leave/`, `src/components/documents/` |
| State | Ledger data, loading and error flags, concurrency guards, summary | `src/store/useLedgerStore.ts` |
| Domain logic | Liability math, validation, thresholds, summaries, formatting | `src/lib/leaveLogic.ts` |
| Data mapping | Taskade row to employee, field-path fallbacks, recomputation | `src/lib/employeeData.ts` |
| Platform SDK | Gateway requests, project rows, flows, agent chat, OIDC bridge | `src/lib/genesis-*`, `src/lib/agent-chat/` |
| Cross-cutting | Logging, error mapping, safe dates, CSV | `src/lib/logger.ts`, `src/lib/userFacingError.ts`, `src/lib/date.ts`, `src/lib/csv.ts` |

There is no application server in this repository. Taskade owns hosting, storage, identity and the gateway; the app is the browser-side surface.

### Request to ledger

```mermaid
sequenceDiagram
  autonumber
  participant HR as HR official
  participant App as Genesis SPA
  participant OIDC as OIDC provider
  participant GW as Taskade gateway
  participant L as Leave Ledger
  participant AU as ZAR audit flow

  HR->>App: Open the application
  App->>OIDC: Discover /_genesis/auth
  OIDC-->>App: id_token
  App->>GW: GET ledger rows with Bearer token
  GW-->>App: Flat row array
  App->>App: Map fields, recompute, attach warnings
  App->>L: Validated create, update or delete
  App->>AU: runFlow(total, count, critical, top five, SA date)
  AU-->>App: Summary attached to the audit log
```

## Tech Stack

| Layer | Technology | Version / evidence |
| --- | --- | --- |
| Runtime and hosting | Taskade Genesis (React SPA) | Taskade platform; `apps/default/package.json` |
| UI framework | React | `^18.3.1` |
| Language | TypeScript | `^5.4.5` |
| Styling | Tailwind CSS 3 + shadcn/ui + Radix UI primitives | `tailwindcss ^3.4.17`, `@radix-ui/*` |
| Icons and charts | lucide-react, Recharts | `^0.577.0`, `2.15.4` |
| State | Zustand | `^4.5.5` |
| Identity | OIDC via oidc-client-ts and react-oidc-context | `^3.4.1`, `^3.3.0` |
| Data access | Taskade gateway and genesis-data SDK, Papa Parse | `papaparse ^5.4.1` |
| AI | Vercel AI SDK with Taskade agents | `ai ^6.0.218`, `@ai-sdk/react` |
| Testing | Vitest with v8 coverage, esbuild syntax checks | `vitest ^4.0.17`, `esbuild ^0.27.7` |
| Tooling runtime | Node.js 20 or newer (CI uses 22), npm | `package.json` engines, `.github/workflows/ci.yml` |
| CI | GitHub Actions: typecheck, syntax, coverage; weekly dependency audit | `.github/workflows/` |

## Inside the Experience

The interface is a Taskade Genesis SPA that authenticates against a Taskade-hosted OIDC provider and imports `@taskade/*` workspace packages. Those packages only resolve inside the Taskade build environment, so this repository cannot produce a running copy. **No interface screenshots are shown here**; an invented capture would be worse than none. What is verified from the source is the interface map and the calculation diagram below.

<img src="assets/readme/liability-engine.png" alt="The AN3S liability engine: source figures from HR, closing balance in days, ZAR provisioning, and status. A liability above R50 000 is Critical Debt; at or below it, Optimal. The caption notes that values are recomputed on every read and stored disagreements surface as data-quality warnings." width="100%">

The liability engine above is a brand diagram of the documented calculation (`computeClosingBal`, `computeLiability`, `computeStatus`), not a screenshot.

### Interface map

```mermaid
flowchart TD
  Shell["Application shell"]
  Shell --> Header["Header: NKANGALA identity, refresh, POPIA notice, theme toggle, sign-out"]
  Shell --> KPI["KPI band: total liability, headcount, critical, optimal, flagged"]
  Shell --> Actions["Action bar: Add Employee, Import CSV, Export CSV"]
  Shell --> Nav["Primary navigation"]
  Nav --> Leave["Leave Ledger"]
  Nav --> Docs["Document Workspace"]
  subgraph Tabs["Workspace tabs"]
    T1["Master Table: search, sort, paginate, edit, delete"]
    T2["Risk Dashboard: critical versus optimal, data-quality warnings"]
    T3["ZAR Audit: top five, division breakdown, dispatch"]
  end
  Leave --> Tabs
  Docs --> DPanels["Documents, gap reports, evidence, knowledge base, document chat"]
  Shell --> Chat["Agent chat: ZAR Liability Auditor, Leave Data and Compliance Helper"]
  Shell --> Dialogs["Dialogs: employee form, CSV import, export confirmation, delete, privacy notice"]
```

The application's own interface uses the NKANGALA municipal palette (forest green, warm gold and an olive top bar) through semantic tokens. The AN3S neon system is the layer of this README, not the runtime theme; see [AN3S Design System](#an3s-design-system).

## How It Works

1. **Sign in.** `GenesisAuth` discovers the OIDC configuration at `/_genesis/auth`, the user signs in, and the gateway sync stores the `id_token` in memory.
2. **Read.** `getNodes(LEDGER_PROJECT_ID)` returns every row as one flat array. Each field is read by display name first, then by its stable field path.
3. **Recompute.** Closing balance, liability and status are derived from the source figures. Any disagreement with stored values becomes an advisory issue on the row.
4. **Summarise.** The store keeps the last request's response and recomputes the liability summary: totals, counts, top five and per-division exposure.
5. **Write.** Creates, updates and deletes are validated again in the data layer, then sent through `createNode` / `updateNode` / `deleteNode`.
6. **Audit.** The audit gathers the top five and totals, then triggers the Taskade automation, which logs the figures and writes a grounded executive summary back to the audit log.
7. **Report.** CSV export is serialised locally after an explicit confirmation, with text cells neutralised against formula injection.

### The liability model

```text
closing balance (days) = opening + accrual − taken − forfeited / paid out
liability (ZAR)        = closing balance × daily rate
status                 = Critical Debt when liability > R50 000, else Optimal
```

Day figures are rounded to two decimals and ZAR amounts to cents, half away from zero. The R50 000 threshold is `CRITICAL_THRESHOLD_ZAR` in `src/config/projects.ts`, and it is a management choice, not a statutory limit. The boundary is strict: exactly R50 000 is still Optimal, and that behaviour is covered by tests.

**This is not legal advice.** It does not replace the municipality's leave policy, collective agreements, the BCEA or National Treasury guidance. The assumptions still to be confirmed with HR are listed in [docs/DOMAIN.md](docs/DOMAIN.md).

## From Change to Release

```mermaid
flowchart LR
  A["Change in apps/default/src"] --> B["Every-change gate: typecheck, syntax, coverage"]
  B --> C["Pull request using the repository template"]
  C --> D["CI on GitHub Actions"]
  D --> E["Review and merge to main"]
  E --> F["Taskade Genesis republish"]
  F --> G["Post-deploy health checks"]
  G --> H["Weekly, monthly and quarterly maintenance"]
```

1. **Change the source.** Work inside `apps/default/src`, keeping template-owned `ui/` and `blocks/` untouched.
2. **Run the gate.** `npm run typecheck`, `npm run check:syntax` and `npm run test:coverage` must pass locally before review.
3. **Open a pull request.** The template asks for documentation updates, a personal-data check and UI notes.
4. **Let CI decide.** GitHub Actions repeats the gate on every push and pull request.
5. **Merge and republish.** The Taskade platform builds and hosts the app; a release is a republish of the reviewed commit.
6. **Verify in production.** Load, auth, row reconciliation, a write test, an audit run and a clean console, per [docs/OPERATIONS.md](docs/OPERATIONS.md).
7. **Keep the cadence.** Weekly warnings, monthly audit reconciliation and quarterly access and dependency review, per [docs/MAINTENANCE.md](docs/MAINTENANCE.md).

## Engineering Decisions

**Recompute rather than trust.** A Taskade row can be edited by hand, partially written or left over from an older formula. Trusting the stored closing balance could overstate or understate the municipality's liability, so derived values are always rebuilt from source figures and stored disagreements become visible warnings. The trade-off is a little more work per read in exchange for a number that is defensible.

**Last request wins.** Two overlapping ledger reads are resolved with a monotonically increasing token, so a slow earlier response can never clobber a newer one. Every fetch starts fresh rather than joining an in-flight request, because a fetch issued right after a mutation must reflect that mutation.

**Guards where the race is.** The import and audit overlap checks read state synchronously in the data layer. Disabling a button is a UI courtesy; it does not close a rapid double-click.

**The audit refuses to misstate exposure.** The automation's trigger schema requires a non-negative total liability, so the audit is blocked when net liability is negative instead of clamping the figure. It also uses the South African calendar date, not UTC.

**Testable core, platform shell.** The app's dependencies only resolve inside Taskade, so the repository carries a small root tooling manifest and tests the dependency-free logic, CSV, mapping and store modules directly through the `@` alias. The React shell is covered by a syntax parse and manual QA, which is documented rather than implied.

**Field resolution by name, then path.** The gateway only emits a display-name key when it is unique in the project, so every field read tries the display name first and falls back to the stable field path.

**Secrets stay server-side.** No credentials live in the repository. The app forwards only the signed-in user's OIDC token; the Taskade gateway injects its own service token. Third-party keyed APIs, if ever added, must go through the platform proxy with workspace secrets.

**Semantic tokens, accessible surfaces.** Colour is applied through semantic tokens rather than raw palette classes, the table and dialogs carry accessible labels, the destructive action uses an alert dialog, and the skip link reaches main content. Contrast choices in the municipal palette are documented in `index.css`.

## Development Status

| State | What it covers |
| --- | --- |
| **Implemented** | Authenticated ledger with CRUD; KPI band; risk dashboard; ZAR audit dispatch; CSV import and export with validation; document workspace with four panels; two agent assistants; POPIA notice; PII-redacting logs; gateway hardening; error boundaries; 72 unit tests; project documentation; CI and weekly dependency audit |
| **Verified now** | `npm test`: 4 files, 72 tests passing. Coverage: 93.63% statements, 85.35% branches, 94.73% functions, 94.6% lines (run 2026-12-22). `npm run typecheck` and `npm run check:syntax` are the CI gate |
| **Platform-bound** | The full app build, deployment and OIDC session only exist inside the Taskade environment; `apps/default/scripts/build.mjs` is supplied by the platform and is not part of this export |
| **Known limitations** | No end-to-end browser tests; no server-side monitoring or alerting; no export audit trail; row scoping depends on platform enforcement; the repository contains operational exports and must stay private |
| **Open follow-ups** | POPIA governance decisions (Information Officer details, retention schedule, operator agreements, export audit trail, MFA/SSO policy), and supply-chain tooling beyond the weekly audit. Tracked in [docs/SECURITY.md](docs/SECURITY.md) and [docs/OPERATIONS.md](docs/OPERATIONS.md) |
| **Unverified from this repository** | Row-scoping enforcement, the deployed OIDC configuration and live browser behaviour can only be confirmed in the Taskade environment; they are not provable from source alone |
| **Experimental** | Nothing is marked experimental in the repository |

No public roadmap is published. The documented follow-ups above are the roadmap of record.

## Technical Debt & Risks

Priorities below are engineering assessments, not repository claims.

| Area | Finding | Evidence | Priority | Recommendation |
| --- | --- | --- | --- | --- |
| Reproducibility | The full app cannot be built or deployed from this repository alone | [docs/OPERATIONS.md](docs/OPERATIONS.md) | **High** | Treat the Taskade platform as the build source; keep releases tagged and republish from reviewed commits |
| Privacy control | Row scoping is enforced by the platform, not the client, so it must be verified in production | [docs/SECURITY.md](docs/SECURITY.md), `manifest.json` | **High** | Keep the quarterly re-verification with two accounts; remove leavers promptly |
| Repository confidentiality | The export contains operational records and personal information | [docs/SECURITY.md](docs/SECURITY.md) | **High** | Keep the repository private, restrict collaborators, never attach real exports to issues or forks, purge and rotate if leaked |
| Verification | No end-to-end or component tests; the React shell is checked by syntax parse and manual QA | [docs/TESTING.md](docs/TESTING.md) | **High** | Maintain the manual QA checklist; add browser tests once a deployed harness exists |
| Observability | No server-side monitoring or alerting; errors live in the browser console and the audit log | [docs/OPERATIONS.md](docs/OPERATIONS.md) | **Medium** | Forward platform logs where possible; alert on repeated audit or gateway failures |
| Auditability | CSV exports are local-only, with no record of who exported what | [docs/SECURITY.md](docs/SECURITY.md) | **Medium** | Decide with the Information Officer whether an export trail is required, then log it |
| Supply chain | Only a weekly `npm audit` (high and above); no SBOM or lockfile review of the platform bundle | [docs/SECURITY.md](docs/SECURITY.md), `.github/workflows/dependency-audit.yml` | **Medium** | Add dependency review and an SBOM for the root tooling; rely on the platform for the app bundle |
| Test depth | `csv.ts` is the least-covered module at 83.95% statements | Coverage report, 2026-12-22 | **Low** | Add cases for the uncovered import and export branches |
| Platform coupling | Identity, storage and hosting are all Taskade-owned | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | **Medium** | Accept by design; keep the domain logic free of platform imports so it can move |
| Accessibility | Labels, a skip link, an alert dialog for deletion and documented contrast choices exist, but there is no automated accessibility audit | `apps/default/src/App.tsx`, `apps/default/src/index.css` | **Medium** | Run axe or Lighthouse against the deployed app, record the results and fix what it finds |
| Performance | No bundle-size budget, profiling or Core Web Vitals measurement exists in the repository | The four test files cover logic, CSV, mapping and store only | **Medium** | Measure the deployed SPA (LCP, INP, CLS), set a budget and record it here |

## Getting Started

**Prerequisites:** Node.js 20.11 or newer and npm. CI runs on Node 22.
Ollama or LM Studio is optional (agent chat falls back to the offline responder).

Root quality tooling and tests:

```bash
npm install          # root quality tooling
npm test             # 128 unit tests across 15 files
npm run test:coverage
npm run typecheck    # dependency-free logic modules
npm run check:syntax # esbuild parse of every app source file
npm run test:watch   # watch mode while developing
```

Run the standalone app:

```bash
cd apps/default
npm install
npm run seed         # export -> src/data/*.json + public/media/
npm run dev          # http://127.0.0.1:5173
npm run build        # production bundle in apps/default/dist
npm run preview
```

The app is fully self-contained: no `@taskade/*` packages, no Taskade gateway
and no CDN assets. The seeder is idempotent and quarantines malformed export
files instead of failing. See [apps/default/docs/MIGRATION.md](apps/default/docs/MIGRATION.md)
for the migration decisions and [apps/default/README.md](apps/default/README.md)
for the local runbook.

**Configuration:** no runtime environment variables are required. Optional
secret aliases for the local proxy shim live in `apps/default/.env.local`
(`VITE_SECRET_<ALIAS>`) or the Settings vault. Project, agent and flow
identifiers, the seven divisions and the R50 000 threshold are literals in
`apps/default/src/config/`.

**Deployment:** any static host or the local Vite preview server can serve
`apps/default/dist`. For a desktop executable, Electron or Tauri can package
the same `dist/` output (optional, not included).

<details>
<summary><strong>Repository map</strong></summary>

```text
manifest.json                  Taskade Space export metadata
apps/default/                  The Genesis app (React 18 + TypeScript + Tailwind 3)
  src/
    App.tsx                    Shell: auth gate, header, ledger, dialogs
    components/leave/          Leave-liability UI
    components/documents/      Document workspace UI
    components/ui|blocks/      Template-owned (never edited)
    config/                    Project, agent and flow ids, divisions, threshold
    lib/                       Domain logic, data layer, CSV, logging
    store/useLedgerStore.ts    Zustand ledger store
  docs/                        Genesis platform and template reference
projects/                      Taskade project exports (operational records)
agents/                        Taskade agent exports
automations/                   Taskade automation exports (ZAR audit flow)
media/                         Uploaded assets
docs/                          Project documentation
tools/check-syntax.mjs         esbuild syntax check for every app source
package.json                   Root quality tooling, not the app build
vitest.config.ts               Test harness with the @ -> apps/default/src alias
tsconfig.logic.json            Typecheck for the dependency-free logic modules
assets/brand/                  Official AN3S wordmark, mark and loader
assets/readme/                 README visuals rendered from AN3S tokens
```

</details>

## Development & Contributing

**The every-change gate** is enforced by CI on every push and pull request:

```bash
npm run typecheck
npm run check:syntax
npm run test:coverage
```

The pull-request template also asks for documentation updates, a personal-data check and UI notes. When a policy value, threshold or limit changes, update `src/config/`, `docs/DOMAIN.md`, the Taskade schema and the tests together. The full cadence lives in [docs/MAINTENANCE.md](docs/MAINTENANCE.md).

**Conventions**

- Colours go through semantic tokens; `src/components/ui/` and `src/components/blocks/` are template-owned and never edited.
- Data is read and written only through the gateway helpers (`getNodes`, `createNode`, `updateNode`, `deleteNode`, `runFlow`), never hand-rolled endpoints.
- No new dependencies without a deliberate decision; secrets never enter the repository.
- Tests sit next to their module and import through the `@` alias; mock the platform boundary, not the module under test.

**Documentation**

| Document | Purpose |
| --- | --- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Layers, data flow, state, failure handling, extension points |
| [docs/DOMAIN.md](docs/DOMAIN.md) | Leave-liability semantics, formulas, thresholds, edge cases |
| [docs/SECURITY.md](docs/SECURITY.md) | Threat model, POPIA handling, auth, logging, open risks |
| [docs/OPERATIONS.md](docs/OPERATIONS.md) | Deploy, configure, monitor, troubleshoot, incident response |
| [docs/MAINTENANCE.md](docs/MAINTENANCE.md) | Weekly, monthly and quarterly maintenance cadence |
| [docs/TESTING.md](docs/TESTING.md) | Test strategy, coverage, what is and is not verified |
| [SECURITY.md](SECURITY.md) | Private vulnerability disclosure |
| [CHANGELOG.md](CHANGELOG.md) | Release history |
| [apps/default/docs/](apps/default/docs/) | Genesis platform and template reference |

## AN3S Design System

This README is an AN3S surface. Its hero and liability-engine visuals are rendered from the official AN3S Design System tokens: `deep-space` ground, Neon Pink leading and Neon Cyan answering, Violet and Electric Blue carrying the light between them, Montserrat type, `gradient-glow` for words and `gradient-neon` for edges. The brand assets in `assets/brand/` are the official wordmark, mark and loader SVGs from [AN3S-CREATE/an3s-design-system](https://github.com/AN3S-CREATE/an3s-design-system).

| Surface | How AN3S is applied | Evidence |
| --- | --- | --- |
| **This README** | Hero and engine diagrams composed from AN3S colour, type and gradient tokens | `assets/readme/` |
| **Brand assets** | Official wordmark, mark and loader, unmodified | `assets/brand/` |
| **Application UI** | NKANGALA municipal palette (forest green, gold, olive) through semantic tokens; no AN3S theme | `apps/default/src/index.css` |
| **Application runtime** | No AN3S design-system dependency is installed | `apps/default/package.json` |

Integration status, stated plainly: the AN3S system governs the documentation and brand layer of this repository, not the running application. The app keeps NKANGALA's own municipal identity, which is the correct outcome for a municipality's internal system.

## Project Impact

- **Technical.** A worked example of a platform-native SPA with a dependency-free, heavily tested core: 72 tests and 93.63% statement coverage on the logic, CSV, mapping and store modules, with the platform boundary mocked rather than faked.
- **Operational.** HR gains one ledger instead of scattered spreadsheets, Finance gains a provision it can reconcile, and every audit run leaves a dated record with an executive summary attached.
- **Strategic.** It shows AN3S's working method in public-facing form: measure the domain, encode the rules, test the edges, document the limits, and keep the brand of the builder and the identity of the client distinct.
- **Human.** Employee leave data is treated as personal information under POPIA, minimised, scoped, redacted from logs and exported only after an explicit confirmation.

## License & Ownership

No licence file is present in this repository. The application code, documentation and exported Taskade workspace are proprietary to their owners and are not offered under an open-source licence. The NKANGALA name and municipal data belong to NKANGALA District Municipality; the AN3S name, wordmark, mark and design system are brand assets of AN3S / Andries Liebenberg. Third-party libraries and Montserrat remain under their own licences.

This repository contains operational records. Treat it as confidential: do not reuse its data, and do not publish or fork it without authorisation.

<div align="center">

<br>

<img src="assets/brand/an3s-wordmark.svg" alt="AN3S" width="300">

<strong>Fueling growth at the intersection of Strategy, Chaos, and Experimental Tech.</strong>

Andries Liebenberg &nbsp;·&nbsp; Strategic Development & Growth Advisor for Intelligent Businesses

<a href="https://github.com/AN3S-CREATE">GitHub</a> &nbsp;·&nbsp; <a href="https://github.com/AN3S-CREATE/an3s-design-system">Design System</a>

<sub>Built by AN3S for NKANGALA District Municipality &nbsp;·&nbsp; Est. 2003</sub>

</div>
