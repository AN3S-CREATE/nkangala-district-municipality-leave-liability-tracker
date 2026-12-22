# Operations runbook

## Deployment model

- The app is a Taskade Genesis SPA published from a Taskade Space (`manifest.json`).
- Build and hosting are performed by the Taskade platform toolchain. `apps/default/package.json` describes the app; `apps/default/scripts/build.mjs` is supplied by the platform and is not in this export.
- No runtime environment variables exist. Configuration is code: project, agent and flow ids in `apps/default/src/config/`.
- Custom domain, password protection, row scoping and visibility are platform settings, not repository settings.
- Preview vs published behaviour is documented in `apps/default/docs/05_deployment_publish.md`.

## Configuration inventory

| Constant | File | Purpose |
|---|---|---|
| `LEDGER_PROJECT_ID` | `src/config/projects.ts` | Employee ledger project |
| `AUDIT_LOG_PROJECT_ID` | `src/config/projects.ts` | Liability audit log |
| `AUDIT_FLOW_ID` | `src/config/projects.ts` | ZAR audit automation |
| `DIVISIONS` | `src/config/projects.ts` | Cost-centre options (must match the Taskade select field) |
| `CRITICAL_THRESHOLD_ZAR` | `src/config/projects.ts` | Critical-debt threshold (R50,000) |
| `AGENT_*`, `HELPER_AGENT_*` | `src/config/agent.ts` | Assistant ids/names/URLs |
| `AGENTS`, `PROJECTS` | `src/config/agents.ts` | Document-workspace agents and projects |

Changing an id is a code change and requires a republish.

## Routine operations

The full cadence, owners and evidence requirements live in [MAINTENANCE.md](MAINTENANCE.md). Summary:

| Cadence | Task |
|---|---|
| Every change | `npm test`, `npm run typecheck`, `npm run check:syntax` (CI enforces) |
| Weekly | Clear Risk Dashboard warnings; reconcile the ledger count |
| Monthly | Run the ZAR audit; compare with HR/payroll; review error logs |
| Quarterly | Access review, dependency review, retention/export cleanup, re-verify row scoping |
| On policy change | Update `DIVISIONS`, threshold, limits, the Taskade schema and `docs/DOMAIN.md` together |

## Health checks

There is no health endpoint (static SPA). Use these signals:

1. **Load:** KPI cards render and the ledger table populates.
2. **Auth:** sign-in succeeds and the user's name appears in the top bar.
3. **Data:** row count and total liability reconcile with the Taskade ledger project.
4. **Writes:** add a test row, confirm it appears, then delete it.
5. **Audit:** run the ZAR audit and confirm a new entry in the Liability Audit Log.
6. **Console:** no red errors; `[leave-liability]` logs carry a session id.

## Troubleshooting

| Symptom | Likely cause | Action |
|---|---|---|
| Infinite loading screen | OIDC discovery unreachable or misconfigured | Check `/_genesis/auth/.well-known/openid-configuration`, platform auth settings, then sign in again |
| "Sign-in Error" | Stale session after registration | Retry sign-in (clears user); if persistent, contact the platform admin |
| "Data loading error" banner | Gateway 401/403/5xx, network, or timeout | Dismiss and retry; check session; if 401/403 sign in again; if 5xx retry later |
| KPIs show 0 but Taskade has rows | Row scoping/owner mismatch or gateway failure | Confirm the signed-in user owns the rows and scoping is configured |
| Liability looks wrong | Stored derived values stale or source figures wrong | Check the Risk Dashboard warnings; the app already recomputes from source |
| CSV import rejects rows | Missing ID/name, bad numbers, duplicate ID, >5 MB/5,000 rows | Fix the CSV; the dialog lists each rejected row |
| Audit button rejects | Empty ledger, audit already running, or negative net liability | Add rows / wait / correct negative balances |
| Chat says "warming up" | Agent conversation creation failed | Retry or open the agent's public URL |
| Document panels empty | Project empty or not yet populated | Confirm the project id and rows in Taskade |

## Backup and recovery

- Taskade project data is the system of record; use the platform's export/backup features and the municipality's own backup policy.
- CSV export (`Export CSV`) is a secondary snapshot and contains personal information: store it securely and delete it when done.
- Rollback of the app is a platform republish of the previous build. Keep releases tagged in git.

## Incident response (data breach)

1. Contain: revoke sessions / disable the published app if needed (platform admin).
2. Assess: what personal information, how many data subjects, which operators.
3. Preserve evidence: relevant `[leave-liability]` logs, audit-log entries, access records.
4. Notify: engage the municipality's Information Officer immediately; POPIA requires notifying the Information Regulator and affected data subjects where the breach is material.
5. Remediate and document the root cause.
6. Update this runbook and the threat model.

## Known operational limitations

- No server-side monitoring or alerting: errors live in the browser console and the audit-log project.
- No automated e2e/browser tests: the deployment is a platform build.
- No export audit trail.
- The full app build cannot be reproduced from this repository alone (Taskade toolchain required).
