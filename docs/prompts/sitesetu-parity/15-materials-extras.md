# C3 · Minimum stock, sub-items, voucher

```text
autopilot. Issue #477. Task C3: materials extras. Follow the shared rules in docs/prompts/sitesetu-parity/00-README.md. Do not stop until it is merged, unless truly blocked.

Read the Materials module (stock views, receipts, usage, adjustments) and ADR-090.

Goal:
- A minimum quantity per item per site. Below it, the row is red and the company dashboard banner lists it.
- Sub-items (for example steel by diameter) under one item, if it fits the current model; otherwise write why and skip.
- A debit voucher: material sent from one site to another or returned to a party, as append-only rows.

Done when: tests cover the minimum alert, vouchers in the stock balance, and roles.
```
