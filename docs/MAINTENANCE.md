# Maintenance schedule

This is the operating cadence for the Leave Liability Tracker. It turns the production-readiness recommendations into concrete, evidence-producing tasks.

## Every change

**Gate (enforced by CI):**

```bash
npm test
npm run typecheck
npm run check:syntax
```

Also: update `docs/DOMAIN.md` whenever a policy value changes, and add a `CHANGELOG.md` entry for user-visible changes. The PR template repeats this checklist.

## Weekly

| Task | How | Evidence |
|---|---|---|
| Clear data-quality warnings | Risk Dashboard → review each flagged employee → correct the source row or stored value | Warning count back to 0 (KPI banner) |
| Reconcile ledger count | Compare the Master Table total with the Taskade Leave Ledger project | Matching row counts, or a note explaining the difference |
| Check error logs | Browser console / `[leave-liability]` entries and the audit log | "No unexpected errors" note, or an issue link |

Owner: HR Leave Administrator.

## Monthly

| Task | How | Evidence |
|---|---|---|
| Run the ZAR audit | ZAR Audit tab → Run ZAR Audit | New entry in the Liability Audit Log (`fmH5r52F8bTY4Qob`) |
| Compare against HR/payroll | Reconcile total liability, headcount and critical count with the HR/payroll report | Signed-off comparison or variance explanation |
| Review error logs | Check gateway/audit failures and repeated warnings | Issue links for anything recurring |

Owner: HR Leave Administrator + Finance liaison.

## Quarterly

| Task | How | Evidence |
|---|---|---|
| Access review | Review Taskade collaborators, OIDC accounts and roles; remove leavers | Access list snapshot |
| Dependency review | Triage the scheduled `Dependency audit` workflow and `npm outdated`; upgrade/patch or record a risk acceptance | PR or risk note |
| Retention / export cleanup | Delete stale local CSV exports and expired ledger/audit rows per the retention schedule | Deletion log |
| Re-verify row scoping | Confirm in Taskade team settings that `/attributes/@ownr1` row scoping is still enabled; spot-check with two accounts | Configuration screenshot |

Owner: ICT / Platform Administrator, with the Information Officer for retention.

## On policy change

When a leave policy, threshold or division changes, update **all** of these together:

1. `apps/default/src/config/projects.ts` — `DIVISIONS`, `CRITICAL_THRESHOLD_ZAR`
2. `apps/default/src/lib/leaveLogic.ts` — `EMPLOYEE_LIMITS` / validation rules
3. The Taskade project schema (select options, number fields)
4. `docs/DOMAIN.md` and `CHANGELOG.md`
5. The tests in `apps/default/src/lib/__tests__/leaveLogic.test.ts`

Then run the every-change gate and republish.

## Automation and escalation

- CI (`.github/workflows/ci.yml`) enforces the every-change gate.
- The `Dependency audit` workflow runs weekly and fails on high/critical advisories.
- Any suspected personal-information breach follows the incident procedure in [OPERATIONS.md](OPERATIONS.md#incident-response-data-breach) and goes to the Information Officer immediately.
- Open gaps and platform-owned items are tracked in [SECURITY.md](SECURITY.md) and [OPERATIONS.md](OPERATIONS.md).
