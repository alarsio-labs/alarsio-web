# B4 · Company and site dashboards

```text
autopilot. Issue #469. Task B4: company dashboard and a new site dashboard. Follow the shared rules in docs/prompts/sitesetu-parity/00-README.md. Do not stop until it is merged, unless truly blocked.

Read apps/web/src/app/(app)/overview/page.tsx (owner Today, needsYou, the DPR, edits, payments and owed cards), apps/web/src/app/(app)/sites/[id]/page.tsx, and the B3 kit.

Goal:
- Company dashboard (overview): an alert banner on top for what needs the owner now (DPR not filled on N sites, payments waiting, edits to check, stock below minimum when it exists), count tiles that link to their pages, a site-wise balance table (credit, debit, net) and spend by head.
- Site dashboard (sites/[id] becomes it; site details move to a Details tab): present today, used today, cash balance, DPR state and % done, pending requests, and quick links to the Site menu pages.
- Read only published views. Amounts obey the hide rule. A failed read shows an error, never a false zero.

Done when: tests cover the banner rules and the failed-read case. In the PR, list both pages to check on the Vercel preview at 1440 px and 375 px.
```
