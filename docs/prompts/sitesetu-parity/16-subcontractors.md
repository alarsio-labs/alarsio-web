# C4 · Subcontractors and work orders

```text
autopilot. Issue #478. Task C4: subcontractors and work orders (an add-on). Follow the shared rules in docs/prompts/sitesetu-parity/00-README.md. Do not stop until it is merged, unless truly blocked.

Read ADR-090, the party ledger (20261223100000_party_ledger.sql) and the contractor ledger (20261226110000) as patterns, and DPR work items (ADR-086).

Goal: a subcontractor (name, phone, work types), a work order per site (work type, quantity, unit, rate, total), work entries (quantity done, date, photo), and payments, in an append-only ledger: billed, paid, balance. A person page with tabs (B5 pattern) and a list with a summary bar.
- Work entries may be captured on the phone offline; payments are office only.

Done when: tests cover the ledger balance, a work entry above the order quantity (warn, do not block), cancellations, the module switch and a hidden-amounts user.
```
