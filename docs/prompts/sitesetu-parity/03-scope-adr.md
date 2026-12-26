# A3 · Scope ADR-090 (no code)

```text
autopilot. Issue #465. Task A3: write ADR-090 'SiteSetu parity modules'. No code. Follow the shared rules in docs/prompts/sitesetu-parity/00-README.md. Do not stop until it is merged, unless truly blocked.

Read docs/research/sitesetu-2026-12.md, docs/prompts/sitesetu-parity/00-README.md (the task list), docs/FEATURES.md, docs/ARCHITECTURE.md, ADR-085 and ADR-084.

Goal: one Accepted-ready ADR that widens the MVP on purpose.
- List each new module: Other expenses, Material requests, Materials extras, Subcontractors and work orders, Store, Vehicles and fuel, Team tasks, Company invoice, Employee documents. For each: owner module or new module, tables, published reads, who may write, field capture or office only.
- Every new module is an organisation add-on, off by default except the core. Say where the switch lives (Identity) and how RLS and the UI respect it.
- Say how SiteSetu's structure maps to ours: Company menu, Site menu, list template, person pages.
- Say what stays parked: Transportation, Payroll, Performance, Member login, Office assets.
- Employee documents need a DPDP section and a security review before code.
- Update docs/FEATURES.md, docs/ARCHITECTURE.md and docs/DECISIONS-INDEX.md, and CLAUDE.md where it says "nine modules".

Done when: the docs PR is merged. Keep the status Proposed if a real choice is left, and list it in the final answer.
```
