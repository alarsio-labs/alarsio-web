# B7 · Search across people

```text
autopilot. Issue #472. Task B7: one search across all people. Follow the shared rules in docs/prompts/sitesetu-parity/00-README.md. Do not stop until it is merged, unless truly blocked.

Read the workers, labour contractors and parties tables and views, apps/web/src/components/app/search-form.tsx, and the B1 shell.

Goal: one search box (Company menu "Search", and a shortcut in the header) across workers, labour contractors and parties, later subcontractors and vehicles. Tabs by type, as SiteSetu does. Each result shows its site(s) and has View and Payment actions.
- Search by name, phone, worker ID and father's name where they exist. Only rows the user may see (RLS).
- Keep it fast: an index or a published search view if needed.

Done when: tests cover each type, a user who cannot see a site, and empty and long queries.
```
