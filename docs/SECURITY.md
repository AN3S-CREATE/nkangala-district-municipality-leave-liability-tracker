# Security, privacy & POPIA

## Scope and posture

This app processes **employee personal information** for a South African municipality: staff number, name, division, daily rate and leave balances. It runs inside the Taskade platform, which provides hosting, identity and storage. The repository contains no server code and no secrets.

**Security is layered:** platform (OIDC, gateway, row scoping, infrastructure) + application (auth gate, owner stamping, validation, safe error copy, PII-redacting logs, export warnings).

## Assets

| Asset | Sensitivity |
|---|---|
| Employee names, staff numbers, daily rates, leave balances | High (personal information under POPIA) |
| Derived liability figures and audit summaries | High (financial + personal) |
| OIDC `id_token` | High (session credential) |
| Taskade gateway token | High (platform-managed, never in the app) |
| Documents, evidence, gap reports, knowledge base | Medium–High (may contain personal information) |

## Trust boundaries

```mermaid
flowchart LR
  B[Browser / SPA] -->|Bearer id_token| P[Director proxy]
  P -->|platform token| G[Taskade gateway]
  G --> S[(Taskade projects)]
  B --> O[OIDC provider /_genesis/auth]
  B --> A[Taskade agents]
```

- The browser is untrusted: every write is validated again in the data layer.
- The gateway delegates per-row authorization to the app by default; `manifest.json` enables row scoping on `/attributes/@ownr1`.
- The `id_token` lives in memory only (module variable), never `localStorage`.

## Authentication & authorization

- Sign-in is mandatory before any ledger or document UI renders.
- `automaticSilentRenew` keeps the session alive; sign-out uses the OIDC end-session flow with error handling.
- Writes are refused when the OIDC subject is missing (no owner would be stamped).
- Row scoping is a **platform-enforced** control. Client-side filtering alone is not a privacy boundary. Verify in the Taskade team settings that row scoping is active in production.

## Threat model (summary)

| Threat | Control | Residual risk |
|---|---|---|
| Unauthenticated access | OIDC gate | Platform config must keep auth required |
| Cross-user data access | Row scoping + owner stamping | Depends on platform scoping being enabled |
| Stolen/expired session | Silent renew, short-lived tokens, sign-out | No app-level re-auth for exports |
| PII leaking into logs | `logger` redacts names, ids, emails, tokens | Console logs are visible to the local user |
| CSV formula injection | Text cells prefixed when starting with `= + - @` | Other spreadsheet vectors (e.g. DDE) are outside app control |
| Malicious CSV payload | Size/row caps, numeric parsing, per-row validation | Partial imports are possible by design |
| Oversized/malformed gateway data | Numeric coercion, advisory issues, typed errors | No full JSON-schema validation of gateway rows |
| XSS via stored fields | React escapes all rendered text; no `dangerouslySetInnerHTML` in app code | Markdown rendering in chat surfaces is library-owned |
| Error-message information disclosure | Friendly user copy; technical detail logged only | Preview mode intentionally shows more |
| Supply chain (npm) | Platform-provided bundle; root tooling deps are dev-only | No SBOM or dependency scanning yet |
| Data exfiltration via export | Explicit POPIA confirmation dialog before export | Authorised users can still export; no export audit trail |

## POPIA handling

- **Purpose:** leave-liability provisioning and workforce/financial planning.
- **Minimisation:** the app collects only what the ledger needs; no ID numbers, bank details, health data or contact details.
- **Access:** authenticated officials only; per-row scoping by owner.
- **Retention:** governed by the municipality's records-retention schedule in the Taskade workspace. Local CSV exports are outside the app's control and must be deleted after use.
- **Transparency:** an in-app POPIA notice is available from the header.
- **Data subject rights:** access/correction requests go to the municipality's Information Officer. The app does not implement request workflows.
- **Operator agreements:** the municipality must ensure Taskade/Subquadratic and any other operators are covered by appropriate processing agreements.

Open items requiring the municipality (not code):

1. Confirm the Information Officer's contact details and published PAIA/POPIA manual.
2. Confirm the retention schedule and deletion procedure for ledger rows and audit logs.
3. Confirm that platform row scoping and access reviews are enabled in production.
4. Decide whether an **export audit trail** (who exported what, when) is required; today exports are local-only.
5. Consider MFA/SSO policy for municipal accounts (platform-level).

## Repository data

The Taskade workspace exports in `projects/`, `media/`, `agents/` and `automations/` contain operational records (employee names, staff numbers, rates and balances). The repository must therefore be treated as **confidential**:

- Keep it private and restrict collaborators.
- Do not attach real exports to issues, PRs or public forks.
- If real personal data has entered git history, purge it and rotate any exposed material per the municipality's breach procedure.
- Prefer synthetic data for demos and screenshots.

## Secrets

No credentials are committed. There is no `.env` usage: project, agent and flow ids are non-secret configuration literals. Keyed third-party APIs, if ever added, must use `GenesisClient.proxy()` with workspace secrets and a `{{secret}}` placeholder.

## Logging

`src/lib/logger.ts` emits structured console records with a session id. It redacts sensitive keys (names, employee ids, e-mail, owner, subject, tokens, passwords, secrets) and truncates long strings. Gateway error bodies are kept out of user-facing copy.

## Reporting a vulnerability

See [SECURITY.md](../SECURITY.md). Do not open a public issue for a vulnerability involving personal information.
