# B3 · List template and table kit

```text
autopilot. Issue #468. Task B3: one list-page template and a richer table kit. Follow the shared rules in docs/prompts/sitesetu-parity/00-README.md. Do not stop until it is merged, unless truly blocked.

Read apps/web/src/components/app/data-table.tsx, stat-card.tsx, search-form.tsx, page-head.tsx, apps/web/src/lib/xlsx.ts and the export routes, and the wages, advances and payments pages.

Goal: every list page looks and works the same, like SiteSetu.
- A ListPage template: title card (title, Add button, totals), then a filter bar (date range, site, person, module, search), then the table.
- DataTable: sort, pagination, icon row actions (payment, view, edit, history) each with a text label for screen readers, an "entered by" column and Office/Site tags.
- A summary bar component (credit, debit, balance; or present, absent, leave).
- An export bar: Excel (existing helper), PDF and Print through a print stylesheet (@media print), so no new PDF library unless truly needed.
- Filters live in the URL so a link keeps them.
- Move wages, advances and payments onto it. Do not change what data they read.

Done when: component tests cover sort, filters, paging and empty states, and the three pages work the same as before plus the new tools.
```
