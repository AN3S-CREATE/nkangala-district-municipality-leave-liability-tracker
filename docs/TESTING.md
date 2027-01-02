# Testing

## Why the harness is at the repository root

The repository root holds a small tooling manifest with dev dependencies (`vitest`, `papaparse`, `zustand`, `typescript`, `esbuild`) so unit tests, logic typechecking, and syntax checks can run quickly without installing the full UI dependency graph. Tests import application code through the `@` alias (`vitest.config.ts`), so they exercise the real source.

The standalone app in `apps/default` also installs and builds cleanly on its own (`npm ci && npm run typecheck && npm run build && npm run smoke`), with zero `@taskade/*` workspace packages required.

## Commands

```bash
# Root quality tooling
npm ci
npm test               # run once
npm run test:watch     # watch mode
npm run test:coverage  # v8 coverage with thresholds
npm run typecheck      # tsc over the dependency-free logic modules
npm run check:syntax   # esbuild parse of every app source file

# Standalone app (from apps/default)
npm ci
npm run typecheck      # tsc --noEmit
npm run build          # vite build -> dist/
npm run smoke:dist     # verify dist/index.html and relative asset refs
npm run smoke:http     # serve dist/ on loopback and smoke-check responses
```

## What is covered

The root Vitest harness runs **15 test files (128 tests)** across domain logic, CSV parsing/export, data mapping, store state, local runtime storage, bounded egress, secrets, automations, seed contract, offline responder, and agent chat.

Latest core coverage (enforced on the four core modules):

| Metric | Result | Threshold |
|---|---|---|
| Statements | 93.63% | 80% |
| Branches | 85.35% | 75% |
| Functions | 94.73% | 80% |
| Lines | 94.60% | 80% |

Key core suites:

| Suite | File | Focus |
|---|---|---|
| Domain logic | `apps/default/src/lib/__tests__/leaveLogic.test.ts` | Closing balance, liability rounding, threshold boundary, validation limits, ZAR/day formatting, summaries, top-five tie-break, non-finite guards |
| CSV | `apps/default/src/lib/__tests__/csv.test.ts` | Header aliases/BOM, missing columns, per-row rejection, duplicates (file + ledger), row cap, defaults, formula-injection neutralization, export round-trip |
| Data mapping | `apps/default/src/lib/__tests__/employeeData.test.ts` | Display-name and field-path fallbacks, recomputation vs stored values, malformed numbers, missing identity, CRUD gateway calls, owner stamping, validation before writes |
| Store | `apps/default/src/store/__tests__/useLedgerStore.test.ts` | Fetch success/failure, stale-response discard, mutation refresh, import dedupe/failures/overlap guard, audit preconditions, exact flow payload, failure reset |

## What is not covered (and why)

| Area | Reason | Mitigation |
|---|---|---|
| React components / dialogs | Node test environment (`vitest.config.ts`) without DOM/jsdom | `apps/default` `typecheck`, `check:syntax`, `build`, and manual browser QA |
| Auth gate / OIDC | Optional external provider | Manual sign-in/sign-out checks when enabled |
| End-to-end browser flows | No Playwright/Cypress suite configured | `smoke:dist` / `smoke:http` checks plus manual QA checklist in `docs/OPERATIONS.md` |
| CSV file download | Needs a DOM | Export serialization is tested; the download helper is trivial |

## Adding tests

1. Put tests next to the module as `*.test.ts` (or in a `__tests__/` folder).
2. Import via `@/...` so the alias resolution is exercised.
3. Mock the platform boundary (`@/lib/genesis-data`, `@/lib/genesis-flows`) rather than the module under test.
4. Reset the zustand store between tests (`useLedgerStore.setState(...)`) because it is module-level state.
5. Prefer table-driven cases for validation boundaries and numeric edge cases (`NaN`, `Infinity`, negative, exactly-threshold).

## CI

`.github/workflows/ci.yml` runs two jobs on every push/PR:
1. `quality`: root `npm ci` → `typecheck` → `check:syntax` → `test:coverage`.
2. `standalone-app`: `apps/default` `npm ci` → `typecheck` → `build` → `smoke:dist` → `smoke:http`.
