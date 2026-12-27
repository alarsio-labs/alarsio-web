# B1 · Sidebar with Company and Site menus

```text
autopilot. Issue #466. Task B1: web app shell with a Company menu and a Site menu. Follow the shared rules in docs/prompts/sitesetu-parity/00-README.md. Do not stop until it is merged, unless truly blocked.

Read apps/web/src/app/(app)/layout.tsx, apps/web/src/components/app/ (AppFrame, AppTopBar, sidebar-nav.tsx, site-tabs.tsx, site-picker.tsx), apps/web/src/lib/dashboard/links.ts and its tests, and docs/DESIGN.md section 5.

Goal: SiteSetu's structure in our look.
- Desktop: a left sidebar. Company menu: Dashboard, Sites, Payment requests, Material requests, Team and access, DPR, Edit review, Search, Export, Account.
- After a site is picked (from Sites or a switcher at the top of the sidebar), a Site menu: Dashboard, Workers, Attendance, Parties, Materials, Cash, then add-ons as they appear. The header shows the site name and a way back to Company.
- Keep the roles from links.ts (a supervisor, an accountant and a project manager see only their links). Links to pages that do not exist yet are not shown.
- Under 768 px: the existing bottom bar, plus a menu sheet.
- Keep the slate, orange and white tokens, Inter, and Hindi.

Done when: links tests cover each role and both menus, and every existing page still opens. In the PR, list the pages to check on the Vercel preview at 1440 px and 375 px, English and Hindi.
```
