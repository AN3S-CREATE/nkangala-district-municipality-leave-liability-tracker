# Domain model

> This document describes what the application calculates. It is not legal advice, and it does not replace the municipality's leave policy, collective agreements, the BCEA or National Treasury guidance.

## Core concepts

An **employee leave record** captures leave days owed at a point in time and converts them into a **ZAR provisioning liability**:

```
closing balance (days) = opening balance + accrual − days taken − days forfeited/paid out
liability (ZAR)        = closing balance × daily rate
status                 = "Critical Debt" if liability > R50,000, otherwise "Optimal"
```

All day figures are rounded to two decimals; ZAR amounts are rounded to cents (half away from zero). The threshold is `CRITICAL_THRESHOLD_ZAR` in `src/config/projects.ts`.

## Ledger fields

| Field | Taskade field path | Semantics |
|---|---|---|
| Employee ID | `/attributes/@e1d02` | Unique staff number (max 64 chars in the app) |
| Employee Name | `/attributes/@nam3x` | Display name (max 200 chars) |
| Cost Centre / Division | `/attributes/@ccd9k` | Select option id; label resolved from `DIVISIONS` |
| Daily Rate ZAR | `/attributes/@rat7q` | Cost of one leave day; 0 is allowed but flagged |
| Opening Bal | `/attributes/@opn4w` | Days carried into the period; may be negative |
| Accrual Rate | `/attributes/@acr8z` | Days accrued in the period (default 24 for CSV imports) |
| Less Taken | `/attributes/@tkn2m` | Days used in the period |
| Less Forf / Payouts | `/attributes/@frf5p` | Days forfeited or paid out |
| Closing Bal | `/attributes/@cls6v` | **Derived**; recomputed on read |
| Provisioning Liability ZAR | `/attributes/@prv1j` | **Derived**; recomputed on read |
| Liability Status | `/attributes/@sts9h` | **Derived** select (`crit` / `opt`) |
| Owner ID | `/attributes/@ownr1` | Signed-in user's OIDC `sub`, used for row scoping |

The app reads each field by **display name first, then field path**, because the gateway only emits a display-name key when it is unique in the project.

## Why derived values are recomputed

A Taskade row can be edited by hand, partially written, or left over from an older formula. Trusting the stored `Closing Bal` / `Provisioning Liability ZAR` / `Liability Status` could overstate or understate the municipality's liability. On every read:

1. Closing balance, liability and status are recomputed from the source figures.
2. If the stored values differ beyond `R0.01` / one status step, an advisory issue is attached to the row.
3. The dashboard shows a warning banner and the Risk Dashboard lists the affected employees.

Advisory issues never block rendering.

## Data-quality rules

| Condition | Severity |
|---|---|
| Any figure is `NaN`/`Infinity` | Warning |
| Daily rate is negative or zero | Warning |
| Accrual/taken/forfeited is negative | Warning |
| Closing balance is negative (employee owes leave) | Warning (legitimate, but worth review) |
| Closing balance < −60 or > 730 days | Warning (review floor/ceiling) |
| Stored derived value or status disagrees | Warning |
| Employee ID or name missing | Warning |

**Blocking** validation (form + data layer): required ID/name/division, length caps, daily rate 0–1,000,000, accrual 0–60, taken/forfeited 0–3,650, opening −3,650–3,650. Limits live in `EMPLOYEE_LIMITS` (`src/lib/leaveLogic.ts`).

## CSV ingestion rules

- Required columns: `Employee ID`, `Employee Name`. Aliases such as `Name`, `Division`, `Daily Rate` are accepted.
- `Daily Rate ZAR` is required and must be a number ≥ 0.
- Blank `Accrual Rate` defaults to 24; other blank numeric fields default to 0.
- Duplicate Employee IDs (within the file **or** against the ledger) are rejected per row.
- Maximum 5 MB file / 5,000 rows.
- Invalid rows are skipped and reported; valid rows still import (a partial import).
- Export neutralizes spreadsheet formula injection in text cells and keeps numeric cells numeric.

## ZAR audit automation

`Run ZAR Audit` sends `{ totalLiability, employeesCount, criticalCount, topFiveJson, auditDate }` to the Taskade automation `01KWMW3G6NAK7DQS4ED02ZSCPT`:

1. Logs the raw figures to the Liability Audit Log project (`fmH5r52F8bTY4Qob`).
2. Generates a grounded executive summary constrained to the supplied figures.
3. Attaches the summary to the audit entry.

The audit is blocked when the ledger is empty, already running, or when **net liability is negative** (the automation's trigger schema requires `totalLiability >= 0`; clamping would misstate exposure). `auditDate` is the South African calendar date (`Africa/Johannesburg`), not UTC.

## Assumptions to confirm with HR

- `Accrual Rate` is the accrual for the period being reported; the app does not model a leave cycle start/end date.
- There are no policy caps (e.g. maximum carry-over) or forfeiture rules beyond the entered `Less Forf / Payouts`.
- `Daily Rate ZAR` is the agreed cost per leave day; the app does not derive it from salary.
- Negative balances are valid data (employee owes leave), not errors.
- The R50,000 critical threshold is a management choice, not a statutory limit.
