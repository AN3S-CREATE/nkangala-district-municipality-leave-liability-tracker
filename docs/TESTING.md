# Testing

## Why the harness is at the repository root

The app's own manifest depends on `@taskade/*` workspace packages that only resolve inside the Taskade build environment, so `npm install` inside `apps/default` cannot succeed in a normal checkout. The repository root therefore has a small tooling manifest with public dev dependencies (`vitest`, `papaparse`, `zustand`, `typescript`, `esbuild`). Tests import application code through the `@` alias (`vitest.config.ts`), so they exercise the real source.

## Commands

```bash
npm install
npm test               # run once
npm run test:watch     # watch mode
npm run test:coverage  # v8 coverage with thresholds
npm run typecheck      # tsc over the dependency-free logic modules
npm run check:syntax   # esbuild parse of every app source file
```

## What is covered

| Suite | File | Focus |
|---|---|---|
| Domain logic | `apps/default/src/lib/__tests__/leaveLogic.test.ts` | Closing balance, liability rounding, threshold boundary, validation limits, ZAR/day formatting, summaries, top-five tie-break, non-finite guards |
| CSV | `apps/default/src/lib/__tests__/csv.test.ts` | Header aliases/BOM, missing columns, per-row rejection, duplicates (file + ledger), row cap, defaults, formula-injection neutralization, export round-trip |
| Data mapping | `apps/default/src/lib/__tests__/employeeData.test.ts` | Display-name and field-path fallbacks, recomputation vs stored values, malformed numbers, missing identity, CRUD gateway calls, owner stamping, validation before writes |
| Store | `apps/default/src/store/__tests__/useLedgerStore.test.ts` | Fetch success/failure, stale-response discard, mutation refresh, import dedupe/failures/overlap guard, audit preconditions, exact flow payload, failure reset |

Latest result: **70 tests passing**, coverage on the four core modules:

| Metric | Result | Threshold |
|---|---|---|
| Statements | 93.37% | 80% |
| Branches | 85.32% | 75% |
| Functions | 94.54% | 80% |
| Lines | 94.44% | 80% |

## What is not covered (and why)

| Area | Reason | Mitigation |
|---|---|---|
| React components / dialogs | Would require the full platform dependency graph (Radix, AI SDK, shadcn, React DOM) | `check:syntax` parses every file; manual browser QA on the platform |
| Auth gate / OIDC | Needs a live OIDC provider | Manual sign-in/sign-out checks in preview and production |
| Gateway transport | Needs the Taskade proxy | Logic is isolated; covered indirectly through mocks |
| Full-app typecheck | Missing `@taskade/*` types and most app dependencies | `typecheck` covers the dependency-free modules; platform build typechecks the rest |
| End-to-end browser flows | Requires a deployed Taskade app and credentials | Manual QA checklist in `docs/OPERATIONS.md` |
| CSV file download | Needs a DOM | Export serialization is tested; the download helper is trivial |

## Adding tests

1. Put tests next to the module as `*.test.ts` (or in a `__tests__/` folder).
2. Import via `@/...` so the alias resolution is exercised.
3. Mock the platform boundary (`@/lib/genesis-data`, `@/lib/genesis-flows`) rather than the module under test.
4. Reset the zustand store between tests (`useLedgerStore.setState(...)`) because it is module-level state.
5. Prefer table-driven cases for validation boundaries and numeric edge cases (`NaN`, `Infinity`, negative, exactly-threshold).

## CI

`.github/workflows/ci.yml` runs on every push/PR: `npm ci` → `typecheck` → `check:syntax` → `test:coverage`.
