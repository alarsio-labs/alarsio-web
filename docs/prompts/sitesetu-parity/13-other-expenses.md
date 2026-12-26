# C1 · Other expenses

```text
autopilot. Issue #475. Task C1: other expenses (an add-on). Follow the shared rules in docs/prompts/sitesetu-parity/00-README.md. Do not stop until it is merged, unless truly blocked.

Read ADR-090, the cash book (tables, apply functions, sync, phone SiteCashScreen), Office/Site (ADR-085 M3), and money photos.

Goal: a supervisor records a site expense like ration or water: head, quantity × rate (or an amount), a bill photo, Office or Site, offline. It reduces the site cash balance (unless Office) and shows on the site cash statement and the dashboard's spend by head.
- Decide in ADR-090's terms whether it extends the cash book or is its own table; prefer extending if it stays one writer.
- Heads: a short default list plus custom ones per organisation.

Done when: tests cover offline save, the balance, Office entries, a cancellation, the module switch and a hidden-amounts user.
```
