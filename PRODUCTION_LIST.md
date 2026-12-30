# PRODUCTION_LIST.md

## Repo Snapshot
- **Purpose:** NKANGALA District Municipality Leave Liability Tracker - ZAR provisioning ledger (HR/Finance) with local audit/agent assistance.
- **Current Maturity:** Standalone local Vite+React app builds/runs offline from `apps/default`; tests/typecheck/build pass. HTTP dist smoke passes locally; CI workflow updated for standalone build+smoke (not executed in GitHub this run). Desktop `.exe` packaging requested but not yet implemented.
- **Rebuild Posture:** Local-first/offline-capable. No Taskade cloud runtime in app code path; bounded egress defaults to loopback/blob/data. Reseed from export via `npm run seed`.
- **Last Updated:** 2026-12-27
- **Active Branch:** `main`

## Done (Verified)
- [x] **PROD-001** - Portable standalone build path (relative assets) + one-command local start/serve scripts. | Evidence: `apps/default/vite.config.ts` (`base: './'`), `apps/default/index.html` (relative favicon), `apps/default/package.json` (`start`/`serve`/`desktop` scripts), `apps/default/README.md` runbook. Verification: `apps/default` `npm run build` PASS (2026-12-27). | Date: `2026-12-27`
- [x] **PROD-002** - Optional local desktop shell wrapper (no network install) added. | Evidence: `apps/default/electron/main.mjs`, `apps/default/package.json` (`desktop` uses `npx --no-install electron`). | Date: `2026-12-27`
- [x] **PROD-003** - Windows one-click local launchers for standalone startup (Node check, dep install if missing, uses existing dist when present). | Evidence: `START-LOCAL.cmd`, `apps/default/start-local.cmd` (Node 20+ check, `start:dist` when `dist/index.html` exists, clear port/error message). | Date: `2026-12-27`
- [x] **PROD-004** - Standalone docs corrected (removed stale Taskade gateway/server-side secret claims; clarified local auth/data/secrets/egress/AI fallback). | Evidence: `apps/default/docs/HOW_TO_USE.md`, `apps/default/README.md` (root note already pointed to local runbook). | Date: `2026-12-27`
- [x] **PROD-005** - Neutralized inert Taskade-branded runtime identifier and hardened local automation project-id compatibility. | Evidence: `apps/default/src/lib/theme-bridge.ts` (`local-theme-overrides`), `apps/default/src/lib/local-automations.ts` (accepts `project-id` and legacy `taskade-project-id`). | Date: `2026-12-27`
- [x] **PROD-006** - Regression verification after standalone pass. | Evidence: root `npm test` PASS (15 files, 128 tests, 2026-12-27); `apps/default` `npm run typecheck` PASS (2026-12-27); `apps/default` `npm run build` PASS (2026-12-27). | Date: `2026-12-27`
- [x] **PROD-008** - Secrets/key audit (pre-commit/release gate) completed for tracked/untracked working-tree artifacts. | Evidence: no tracked `.env`/key/secret files (`git ls-files` scan); `.gitignore` covers `.env*`, `apps/default/dist/`, `node_modules/`; working-tree secret-pattern scan over changed text files returned no secret hits; only `.env.example` + local-secrets code/test files matched name scan. Caveat: `apps/default/src/data/*` and export-derived content may contain municipal employee PII - owner must confirm data-sharing policy before public push/release. | Date: `2026-12-27`
- [x] **PROD-010** - Start path made resilient for local/first-run use (preflight + serve-existing-dist path). | Evidence: `apps/default/scripts/preflight.mjs`, `apps/default/package.json` (`preflight`, `start:dist`, `smoke:dist`, `start` includes preflight), `apps/default/start-local.cmd` uses `start:dist` when `dist/index.html` exists. Verification: `node scripts/preflight.mjs start` PASS; `node scripts/smoke-dist.mjs` PASS on existing dist (2 asset refs, 3 asset files) (2026-12-27). | Date: `2026-12-27`
- [x] **PROD-011** - Removed misleading template/runtime prose from standalone HOW_TO_USE (deps/auth/routing/HTTP/agent-chat refs aligned to actual local app). | Evidence: `apps/default/docs/HOW_TO_USE.md` (no react-router-dom/axios/react-oidc-context/agent-chat v2 claims; local auth/chat/data paths documented). | Date: `2026-12-27`
- [x] **PROD-013** - Automated portable dist smoke added (static refs + HTTP serve/fetch). | Evidence: `apps/default/scripts/smoke-dist.mjs`, `apps/default/scripts/smoke-http.mjs`, `apps/default/package.json` (`smoke:dist`, `smoke:http`, `smoke`), `.github/workflows/ci.yml` adds `standalone-app` job (install/typecheck/build/smoke). Verification: `npm run smoke:dist` PASS (2 asset refs, 3 asset files); `npm run smoke:http` PASS (index 706 bytes, 2 asset(s) served on loopback) (2026-12-27). Caveat: GitHub CI workflow not executed in this run. | Date: `2026-12-27`

## In Progress / Partial / Unverified
- [~] **PROD-007** - True packaged desktop distribution (`.exe`) is not built. | Evidence: Electron wrapper exists (`apps/default/electron/main.mjs`) but no pinned Electron/Tauri packaging config/dependency; `desktop` script requires preinstalled Electron.
- [~] **PROD-016** - Commit plan prepared, but no commit/push performed (explicit user confirmation required). | Evidence: working tree contains 92 changed/untracked entries (standalone migration + generated data/media + scripts/docs/config). Proposed chunking below.

## To Do - Recommendations to Finish Line

### P0
- [ ] **PROD-016** - Review and commit the uncommitted standalone migration safely.
  - **Recommendation:** Commit in logical chunks after owner confirms PII policy: (1) root tooling/docs/CI/PRODUCTION_LIST, (2) app config/scripts/electron/docs, (3) app runtime/src migration + tests, (4) generated `src/data/*` + `public/media/*` only if data is approved for git. Do not commit `dist/`, `.env*`, or secrets.
  - **Effort:** S
  - **File/Area:** working tree (92 entries)
  - **Acceptance Criteria:** intended standalone changes committed; no secrets/dist artifacts committed; build/tests remain green; push only after explicit confirmation.

### P1
- [ ] **PROD-009** - Package a reproducible desktop Windows `.exe` (offline installer) instead of relying on preinstalled Electron.
  - **Recommendation:** User selected `.exe`. Preferred minimal path: add pinned `electron` + `electron-builder` devDependencies, add `electron-builder` config targeting NSIS/portable `.exe`, set `main` to `electron/main.mjs`, script `dist:exe` = build + package, and keep load target as local `dist/index.html`. Verify on Windows by producing installer/portable exe. (Tauri is smaller but needs Rust toolchain; heavier bootstrap.)
  - **Effort:** M/L
  - **File/Area:** `apps/default/package.json`, `apps/default/package-lock.json`, `apps/default/electron/main.mjs`, new builder config, release docs
  - **Acceptance Criteria:** clean Windows machine can install/run `.exe` without Node/dev commands; packaged app loads local data and works offline.

### P2
- [ ] **PROD-012** - Clean inert legacy export metadata at source/seed generation (not just runtime compatibility).
  - **Recommendation:** Normalize `taskade-project-id` -> `project-id` during seed/export generation; optionally map legacy `pieceName` metadata to neutral local names.
  - **Effort:** M
  - **File/Area:** `apps/default/scripts/seed-from-export.ts`, `apps/default/src/data/automations.json`, `apps/default/src/data/agents.json`
  - **Acceptance Criteria:** reseed produces neutral metadata; runtime still accepts legacy format; tests pass.

- [ ] **PROD-017** - Add a "no-rebuild" operator note and port-conflict handling in docs/UI.
  - **Recommendation:** Document `start:dist` and port override (`npm run serve -- --port 4174`) prominently; consider surfacing port in launcher output.
  - **Effort:** S
  - **File/Area:** `apps/default/README.md`, `apps/default/docs/HOW_TO_USE.md`, `apps/default/start-local.cmd`
  - **Acceptance Criteria:** operators can recover from port conflict/existing dist without code edits.

### P3
- [ ] **PROD-014** - Reduce main bundle size warning.
  - **Recommendation:** Apply manual chunks/dynamic imports for heavy UI/reporting paths after measuring.
  - **Effort:** M
  - **File/Area:** `apps/default/vite.config.ts`, app route/panel imports
  - **Acceptance Criteria:** build warning reduced/removed without behavior regressions.

## Retired / Out of Scope
- [ ] **PROD-015** - Taskade cloud runtime / hosted gateway dependency.
  - **Rationale:** Explicitly out of scope for this standalone/offline build; local shim/runtime is the supported path.
