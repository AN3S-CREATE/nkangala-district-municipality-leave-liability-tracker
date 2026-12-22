# Architecture

## Context

This repository is a **Taskade Space export** containing one Genesis app (`apps/default`). Genesis apps are React single-page applications hosted by Taskade. The platform provides OIDC authentication, a data gateway, agents and automations. There is no application server in this repository.

## Runtime layers

| Layer | Responsibility | Files |
|---|---|---|
| Shell / auth gate | OIDC session states, route-less navigation, header, error banner | `src/App.tsx`, `src/components/auth/AuthScreens.tsx`, `src/components/layout/AppHeader.tsx` |
| UI | Leave ledger, KPIs, risk board, audit panel, document workspace, agent chats | `src/components/leave/`, `src/components/documents/` |
| State | Ledger data, loading/error flags, concurrency guards, summary | `src/store/useLedgerStore.ts` |
| Domain logic | Liability math, validation, status thresholds, summaries | `src/lib/leaveLogic.ts` |
| Data mapping | Taskade row ⇄ domain employee, field-path fallbacks, recomputation | `src/lib/employeeData.ts` |
| Platform SDK | Gateway request helper, project rows, flows, agent chat, OIDC bridging | `src/lib/genesis-*`, `src/lib/agent-chat/` |
| Cross-cutting | Structured logging, user-facing error mapping, safe dates, CSV | `src/lib/logger.ts`, `src/lib/userFacingError.ts`, `src/lib/date.ts`, `src/lib/csv.ts` |

## Data flow

1. `GenesisAuth` discovers OIDC configuration at `/_genesis/auth`, signs the user in, and `GatewayAuthSync` stores the `id_token` in memory.
2. `gatewayRequest` attaches `Authorization: Bearer <id_token>` to every `/api/taskade/*` request. The Director proxy also injects the platform token server-side.
3. `getNodes(LEDGER_PROJECT_ID)` returns **all** rows as one flat array. `nodeToEmployee` reads each field through `getFieldValue`/`getFieldNumber` using both the display name and the stable field path.
4. Source figures (opening, accrual, taken, forfeited, daily rate) are used to **recompute** closing balance, liability and status. Disagreements with stored values become advisory `issues`.
5. The store applies "last request wins" via a monotonically increasing token and recomputes the summary.
6. Writes are validated again in the data layer, then sent through `createNode`/`updateNode`/`deleteNode`.
7. The ZAR audit gathers the top five and totals, then triggers the Taskade automation through `runFlow`. The automation logs raw figures first, then generates a grounded executive summary.

## Authentication and authorization

- Sign-in is mandatory: `GenesisAuth` → `AuthGate` → `ProtectedApp`.
- The user's `sub` claim is written to the `Owner ID` field on create/update.
- `manifest.json` declares row scoping on `/attributes/@ownr1` with `"enabled": true`. Per Taskade's documentation, real per-user privacy depends on the platform enforcing that scoping; the app also refuses writes when no `sub` is available.
- No secrets live in the repository. Third-party keyed APIs would go through `GenesisClient.proxy()` with `{{secret}}` substitution (none are used today).

## State and concurrency

- `useLedgerStore` (zustand) is the single ledger state.
- `fetchAllRequestToken` discards stale responses so a slow earlier read can never overwrite a newer one.
- `isImporting` and `isAuditing` are checked synchronously before setting the flag, which closes the double-click race that a React-disabled button alone cannot.

## Failure handling

| Failure | Behaviour |
|---|---|
| Gateway network / 5xx / 429 | GET retries twice with exponential backoff + jitter; mutations are never retried |
| Request timeout | 30 s per attempt, aborts via `AbortSignal` |
| 401/403 | User-facing "sign in again" message; technical detail logged only |
| Invalid JSON / HTML error page | Typed `GatewayError`; never rendered raw |
| Malformed row | Numeric coercion to 0, advisory data-quality warnings, row still visible |
| Import row failure | Counted and reported; other rows continue; `isImporting` always resets |
| Audit flow failure | Error banner + toast; `isAuditing` always resets |
| Render crash | `GenesisRoot` boundary (platform) and a granular `ErrorBoundary` around the protected app; raw messages only in preview |
| Chat send failure | Caught; inline alert; no unhandled rejection |

## Extension points

- **New division:** add to `DIVISIONS` in `src/config/projects.ts` *and* the Taskade select field.
- **New ledger field:** add to the `FIELD` map in `src/lib/employeeData.ts`, the `Employee` interface, the form, and the Taskade project schema.
- **New audit output:** extend the flow payload in `useLedgerStore.runAudit` and the automation's `paramsSchema`.
- **New document view:** reuse `useProjectNodes(projectId)`; it is the only read path for project views.

## Boundaries and non-goals

- No server code, database migrations, or infrastructure as code: Taskade owns hosting, storage and identity.
- No client-side encryption: data at rest is protected by the platform.
- No offline mode: the app requires the gateway.
- `src/components/ui/` and `src/components/blocks/` are template-owned and must not be edited.
