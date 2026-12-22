# Security policy

## Supported versions

The deployed app is the published Taskade build from the `main` branch. Security fixes are applied there and republished.

## Reporting a vulnerability

**Do not open a public issue** for anything involving personal information, credentials, authorization bypass, or data exposure.

Report privately to the repository maintainers (`AN3S-CREATE`) with:

- a description of the issue and its impact,
- steps to reproduce (or a proof of concept),
- affected URLs/files and any logs (redact personal information).

You should receive an acknowledgement within 5 working days. If the report concerns personal information processed by NKANGALA District Municipality, it will also be routed to the municipality's Information Officer for POPIA assessment.

## Scope

In scope: the application in `apps/default/src`, its data handling, authorization assumptions and CSV import/export.

Out of scope: the Taskade platform itself (report to Taskade/Subquadratic), social engineering, and the sample data in the repository export.

## Data handling notes

This system processes employee personal information. Never include real employee names, staff numbers, rates or tokens in a report, issue or pull request. See [docs/SECURITY.md](docs/SECURITY.md) for the full security and POPIA posture.
