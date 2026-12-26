# B5 · Worker, contractor and party pages with tabs

```text
autopilot. Issue #470. Task B5: person and party pages with tabs and a summary bar. Follow the shared rules in docs/prompts/sitesetu-parity/00-README.md. Do not stop until it is merged, unless truly blocked.

Read apps/web/src/app/(app)/workers/[id]/page.tsx, apps/web/src/app/(app)/wages/contractors (the #408 contractor ledger), the party views party_directory and party_ledger_lines, advances and payment requests, and the B3 kit.

Goal: one page per person, like SiteSetu.
- Worker: tabs Details, Attendance (month), Payments and advances, Ledger (earned, paid, balance).
- Labour contractor: tabs Payments, Workers, Attendance, Details, with working days, earned, paid and balance.
- Party (new web page): tabs Statement, Materials, Payments, Documents (bill photos), with credit, debit and balance.
- Each has a summary bar and action buttons (Entry, Request, Pending) that open the existing flows. Lists link here from their View action.

Done when: tests cover each page's numbers against the ledgers, a hidden-amounts user, and a person on another site the user cannot see.
```
