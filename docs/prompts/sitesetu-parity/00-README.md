# SiteSetu parity: structure, new modules, supervisor assign

Why: Nikhil's feedback after the SiteSetu demo (26 Dec 2026). SiteSetu's UI is systematic and it
has many modules. We copy its **structure** (sidebar, site panel, list template, summary bars,
person pages with tabs), keep **our look** (colours, Hindi, phone speed), and add the modules
Manish picked. Research: `docs/research/sitesetu-2026-12.md`.

## How to run: 12 sessions
Similar tasks are paired into one session to save time and usage. Each task still gets its own PR.
1. In `C:\Desktop\alarsio-web`: `git checkout main`, then `git pull`.
2. Open a new Claude session with the model below. Paste the prompt from the next `sessions/sNN.md`.
3. Claude runs on autopilot until both tasks are merged, or it is truly blocked.
4. When it lists migrations, run `supabase db push --dry-run`, then `supabase db push`.
5. `/clear` or a new session, then the next file.

No Docker and no local test runs: CI runs typecheck, lint, test, build, expo-doctor and the SQL
suites on every PR.

| Session | File | Issues | Tasks | Model |
| :-- | :-- | :-- | :-- | :-- |
| 1 | `sessions/s01.md` | #463, #464 | Assign fix, then APK 0.1.4 | Sonnet |
| 2 | `sessions/s02.md` | #465, #467 | Scope ADR, then module switches | Opus |
| 3 | `sessions/s03.md` | #466 | Sidebar shell | Opus |
| 4 | `sessions/s04.md` | #468, #471 | Table kit, then site cash statement | Sonnet |
| 5 | `sessions/s05.md` | #469 | Dashboards | Sonnet |
| 6 | `sessions/s06.md` | #470, #472 | Person pages, then search | Sonnet |
| 7 | `sessions/s07.md` | #473, #474 | Attendance upgrade, then phone pass | Sonnet |
| 8 | `sessions/s08.md` | #475, #476 | Other expenses, then material requests | Sonnet |
| 9 | `sessions/s09.md` | #477, #479 | Materials extras, then store | Sonnet |
| 10 | `sessions/s10.md` | #478, #480 | Subcontractors, then vehicles and fuel | Opus |
| 11 | `sessions/s11.md` | #481, #482 | Team tasks, then GST invoice | Sonnet |
| 12 | `sessions/s12.md` | #483 | Employee documents | Opus |

Session 2 runs before 3: the sidebar needs the module switches. After sessions 7 to 12, build a new APK
so phones get the new screens.

## All tasks (the session files point to these)
| # | Issue | File | Task |
| :-- | :-- | :-- | :-- |
| 1 | #463 | `01-supervisor-assign.md` | A1 Supervisor assign check and fix |
| 2 | #464 | `02-apk-0-1-4.md` | A2 Ship APK 0.1.4 |
| 3 | #465 | `03-scope-adr.md` | A3 Scope ADR-092 (no code) |
| 4 | #466 | `04-app-shell.md` | B1 Sidebar with Company and Site menus |
| 5 | #467 | `05-module-switches.md` | B2 Org module switches |
| 6 | #468 | `06-table-kit.md` | B3 List template and table kit |
| 7 | #469 | `07-dashboards.md` | B4 Company and site dashboards |
| 8 | #470 | `08-person-pages.md` | B5 Worker, contractor and party pages with tabs |
| 9 | #471 | `09-site-cash-statement.md` | B6 Site cash statement on web |
| 10 | #472 | `10-global-search.md` | B7 Search across people |
| 11 | #473 | `11-attendance-upgrade.md` | B8 Mark attendance filters, search, hours |
| 12 | #474 | `12-phone-pass.md` | B9 Phone: site tabs, More grid, summary cards |
| 13 | #475 | `13-other-expenses.md` | C1 Other expenses |
| 14 | #476 | `14-material-requests.md` | C2 Material requests |
| 15 | #477 | `15-materials-extras.md` | C3 Minimum stock, sub-items, voucher |
| 16 | #478 | `16-subcontractors.md` | C4 Subcontractors and work orders |
| 17 | #479 | `17-store.md` | C5 Store: tools and machinery |
| 18 | #480 | `18-vehicles-fuel.md` | C6 Vehicles and fuel |
| 19 | #481 | `19-team-tasks.md` | C7 Team tasks |
| 20 | #482 | `20-company-invoice.md` | C8 GST invoice to the client |
| 21 | #483 | `21-employee-documents.md` | C9 Employee documents (DPDP) |

Parked (not picked): Transportation, Payroll (PF/ESIC/TDS), Performance, Member login, Office assets.

## Shared rules (every prompt says "follow 00-README shared rules")
- **Save context, the codebase is large.** Search first (Grep, Glob), then read only the lines you
  need. Never read a file over 300 lines whole. Read `CLAUDE.md` and `docs/DECISIONS-INDEX.md` once
  per session; from `docs/ARCHITECTURE.md` and `docs/DECISIONS.md` read only the sections the task
  needs (ADR-092 once it exists). Do not re-read a file you have not changed. Bound output
  (`git log -n 10 --oneline`, `git diff --stat`, `tail -30`). For a wide search, use an Explore agent.
- **Keep Bash output small (it was 29% of a session).** Never `cat` a file; use Read with
  offset/limit or `sed -n 'A,Bp'`. Pipe long commands through `| tail -30` or `| grep`. Edit
  `docs/FEATURES.md`, `docs/DECISIONS.md` and `STATUS.md` with Grep then Edit, never by reading them
  whole. Wait for CI quietly: `gh pr checks <N> --watch > /dev/null 2>&1; gh pr checks <N> | tail -15`.
  Never print `git diff` in full; use `--stat` or one file.
- RLS on every new table and view (views `security_invoker`). No service-role key. SECURITY DEFINER
  functions check the caller and set `search_path`.
- One writer per table. Ledgers append-only: a correction is a new row. Money in whole paise.
- Four roles only. Every new amount obeys the #406 hide-amounts rule (`can_see_amounts`).
- A new add-on module is hidden and refused when switched off for the organisation (after task 5).
- Field capture saves offline and syncs (rule 6), in 3 taps or fewer.
- Migrations: next free `YYYYMMDDHHMMSS` after main's newest; never edit a merged one. Phone device
  step: next free number in `apps/mobile/src/db/migrations.ts`. Rebuild `sync_push` and
  `purge_closed_tenant` from main's newest version, adding only your lines. Regenerate or hand-match
  `packages/types/src/database.ts`.
- English and Hindi strings for all new text (`apps/web/src/lib/i18n/`, phone i18n).
- Reuse: `apps/web/src/components/app/` (data-table, stat-card, card, status-tag, search-form,
  site-picker, page-head), `apps/web/src/lib/xlsx.ts`, `apps/mobile/src/ui/`, the photo queue in
  `apps/mobile/src/reports/photo-upload.ts`, and the party ledger pattern
  (`supabase/migrations/20261223100000_party_ledger.sql`).
- **Meaningful commits:** several small commits, each one logical change with its tests (for example: migration and SQL test, then server function, then web page, then phone
  screen, then docs). Imperative subject under 72 characters that says what changes for the user or
  the code, e.g. `Add minimum quantity per item and a below-minimum flag`. A short body says why
  when it is not obvious. No "fix", "wip", "update files" or "address review" subjects; squash
  those into the commit they belong to before pushing.
- **Meaningful PRs:** one PR per issue (or per part, if split), small enough to review in one sitting.
  Title in plain words with the issue, e.g. `Show invite-pending people on the site page (#463)`.
  Body: **What** (2-4 bullets a non-coder understands), **Why** (the issue and ADR), **How to test**
  (exact steps, and the pages to open on the Vercel preview), **Migrations** (names, or "none"),
  **Not verified** (for example "not checked in a browser or on a real phone"), and `Closes #N`.
  Reviewers `Nikhil04-ai`, `Anuradhatiwari01`. No AI attribution.
- **Tests: write them, do not run them locally.** Skip autopilot step 4 (local gates). No Docker,
  no `pnpm typecheck/lint/test/test:db/build`, no dev server, no browser or screenshot checks.
  Push, open the PR, then wait with `gh pr checks <N> --watch`. If CI is red, read only the failing
  job's log (`gh run view <id> --log-failed | tail -60`), fix, push, and wait again. Merge only when
  CI is green. Same failure twice: stop and report.
- At the end: update `STATUS.md`, tick `docs/FEATURES.md`, close the issue, and list the exact
  migration names Manish must push to production.
