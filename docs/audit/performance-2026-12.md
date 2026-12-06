# TASK 01 · Performance audit · 6 December 2026

Audit only. No code changed. Baseline is `main` at 6ae74cc. Scores: 1 (bad) to 5 (good). "Not measured" means no number was taken.

## Baseline numbers

| What | Number | How |
| :-- | :-- | :-- |
| Web build | 18.5 s (turbo, `--force`, Next 16.5 Turbopack) | `npx pnpm@9.12.0 turbo run build --filter=web --force` |
| First-load JS, every signed-in route | 505–514 KB raw, `/dashboard` 511 KB raw = 158 KB gzip, 11 chunks | `.next/diagnostics/route-bundle-stats.json` |
| First-load JS, public pages | 484 KB raw (`/privacy` 148 KB gzip) | same |
| Biggest chunks | 229 KB raw (72 KB gz), 164 KB raw (46 KB gz) | same |
| Lighthouse mobile, live www.alarsio.com | Home 80 (FCP 1.7 s, LCP 1.7 s, TBT 620 ms), sign-in 89 (TBT 440 ms), demo 91 (TBT 390 ms), CLS 0 | `npx lighthouse`, performance + a11y + best-practices |
| Lighthouse, signed-in routes | **Not measured** (no test account in this session) | Run Lighthouse in Chrome DevTools while signed in |
| Android JS bundle | **Not measured yet** | `npx expo export --platform android` in `apps/mobile` |
| Android cold start | **Not measured** (no device attached, `adb devices` empty) | `adb shell am start -W -n <package>/.MainActivity` ×5, cold |

## Web (apps/web)

| Point | Score | Why |
| :-- | :-- | :-- |
| Waterfalls | 4 | Pages batch reads in `Promise.all` after one cached auth call. Exceptions: W1–W3, W5. |
| Query efficiency | 4 | No N+1, no `select("*")`, every list capped. Only `/workers` truly paginates (W8–W10). |
| Client vs server split | 5 | 22 `use client` files, all interactive. Excel reader is loaded on demand. |
| Suspense and loading | 2 | One root skeleton `(app)/loading.tsx`. No route has its own `loading.tsx` or `<Suspense>` (W11). |
| Caching and assets | 3 | Cheap proxy, self-hosted fonts. About 50 KB raw CSS on every signed-in page, landing CSS included (W12, W13). |
| Bundle size | 3 | About 505 KB raw first load on every route, even `/privacy` ships 148 KB gzip. Largest shared chunk not yet traced to a package. |
| Lighthouse (public) | 4 | 80–91. TBT is the weak point (390–620 ms). |

Findings, worst first (file:line under `apps/web/src/app`):
- **W11 Med** No page streams slow parts; each waits for all queries before painting. Add `<Suspense>` around the slow list or summary, and a `loading.tsx` for the routes without one: advances, attendance, attendance/[id], dashboard, export, materials, overview, reports, reports/[id], sites, sites/[id], sites/new, staff/usage, team, wages, wages/[period], workers, workers/[id].
- **W5 Med** `lib/supabase/server.ts:36` `getAuthUser` calls `auth.getUser()` (a network round trip) once per request, in the layout. Use `getClaims()` as `proxy.ts:62` already does.
- **W12 Med** `(app)/layout.tsx:13-15` loads `landing.css` (14 KB), `v2-form.css` (6.5 KB) and `console.css` (30 KB) raw on every signed-in page. Scope the first two.
- **W8 Med** `(app)/attendance/page.tsx:25-27,81-90` three caps of 1000 rows, six parallel queries. Use a smaller default page or `.range()`.
- **W1 Med** `(app)/sites/page.tsx:60-73` sequential `sites` query then `showSiteReview`; guard adds `getUser` then an rpc (`sites/guard.ts:16-19`).
- **W2 Med** `(app)/sites/[id]/page.tsx:34,40,54,84` four serial hops. Combine into one `Promise.all` (about 5 round trips to 3).
- **W3 Low** `(app)/workers/page.tsx:68-75` `siteRow` then `rosterData`, both only need `siteId`.
- **W6 Low** `(app)/reports/[id]/page.tsx:85-90` one `createSignedUrl` per photo; use `createSignedUrls`.
- **W7 Low** `(app)/reports/[id]/page.tsx:53,66` revisions and photos could start with the report read.
- **W9 Low** hard caps with no `.range()`: `overview/page.tsx:24-26`, `sites/page.tsx:14`, `materials/page.tsx:31`, `advances/page.tsx:27`. Fine for 2–20 sites.
- **W10 Low** `(app)/workers/page.tsx:84` `.in("id", siteWorkerIds)` puts every id in the URL. Use a view or rpc.
- **W4 Low** `(app)/layout.tsx:25-31` profile name is a second query after memberships.
- **W13 Low** `app/fonts.ts:5-14` one module defines console and auth fonts; auth fonts may be bundled or preloaded for console pages (not confirmed).
- **W14 Low** `components/app/app-frame.tsx:1-3,30` client frame also pulls `AppTopBar` and `orgLinks` into the client bundle (small).
- **W15/W16 No change** report `<img>` with signed URLs (keep); export ZIP built in memory (by design, ADR-026).

## Android (apps/mobile, paths under `src/`)

| Point | Score | Why |
| :-- | :-- | :-- |
| Startup | 3 | `PRAGMA quick_check` on every cold start (M7), forced 1.5 s brand splash. Fonts and i18n are cheap. Cold start itself not measured. |
| List rendering | 2 | No FlatList or FlashList anywhere. Every list is `ScrollView` plus `.map`, no `React.memo`. Register renders every worker. Safe only because reads are capped. |
| Re-renders | 4 | Contexts are stable and polls skip `setState` when data is unchanged. Cost is in polling, not render logic. |
| SQLite | 3 | WAL, transactions and chunking are sound. Weak: `json_extract` scans over never-pruned `synced` rows (M2–M4), N+1 in `readToday`. |
| Sync and battery | 3 | Sync triggers are sensible, location is one-shot. 3 s and 5 s polls run on every mounted screen with no focus or AppState gate (M5, M6). |
| Images | 4 | Resize to 1600 px, JPEG 0.7, cap per photo. Picker uses `quality: 1` (M10), avatar base64 built char by char (M9). |
| Memory (3 GB phone) | 3 | A 3000-row payload parse per poll and whole mirrors in memory can spike on big accounts. No leaked listeners found. |

Findings, worst first:
- **M1 High** `today/read-today.ts:32-43`, `screens/HomeScreen.tsx:81,149` per-site loop of `await listVisits / readRegister / findReport`, re-run by `setInterval` every 3 s.
- **M2 High** `attendance/register-store.ts:72,113`, `sync/outbox.ts:396-402` `SCAN_LIMIT = 3000` rows, `json_extract(payload,'$.site_id')`, then `JSON.parse` on each row, on every poll. Add an indexed `site_id` column.
- **M3 High** `sync/outbox.ts:368` `synced` outbox rows are never deleted ("until a cleanup rule is decided"). This makes M2 and M4 grow forever. Prune old `synced` rows.
- **M4 Med** `db/migrations.ts:33,55` only `outbox(status, seq)` and `outbox(author_id, status, seq)`. Add `(author_id, entity, seq)`.
- **M5 Med** `screens/HomeScreen.tsx:149`, `DayRegisterScreen.tsx:163`, `ReportSitesScreen.tsx:105` and other screens each run their own `setInterval`. No `useFocusEffect` or AppState gate (only `DailyReportScreen.tsx:222`). Stacked screens poll together.
- **M6 Med** `sync/SyncBar.tsx:35,61` polls `countByStatus` every 5 s. Subscribe to the engine instead.
- **M7 Med** `db/open-device-db.ts:88` `PRAGMA quick_check` reads the whole encrypted file (photo blobs live in `device_files`, `migrations.ts:381`) on every cold start. Run only after a crash flag or migration.
- **M8 Med** `sync/pull.ts:271-307` one insert per row for sites, materials, roster, approved days, report status. Use the 100-row chunks already used at `:323`.
- **M9 Med** `auth/avatar-device.ts:45-57,62,72` base64 data URI built one character at a time on every call. Write a cache file and use `file://`.
- **M10 Low** `reports/photo-device.ts:42` `quality: 1` writes a full-size JPEG before resize.
- **M11 Low** `reports/photo-store.ts:126-127` one query per photo, up to 10.
- **M12/M13 Low** `sync/pull.ts:448` `(? is null or site_id = ?)` defeats an index; `:586,618` `like 'month-%'` skips the range scan.
- **Not an issue** Skeleton animation (`ui/Skeleton.tsx:21`) stops on unmount and respects reduced motion.
- **Not verified** whether the 60 s engine interval (`sync/engine.ts:77`) is paused when the app is backgrounded.

## Database indexes and RLS

Read from migrations only. Row counts and query plans are **not measured**; every index below is a proposal to check with `EXPLAIN` first.

| Point | Score | Why |
| :-- | :-- | :-- |
| Index coverage | 3 | Keys, foreign keys and site/date lookups are covered. Org-wide, date-only and audit paths are not. |
| RLS predicate efficiency | 2 | `has_site_access`, `can_record_on_site`, `can_view_wages` are `SECURITY DEFINER` and take the row column, so they run once per row (D1). |
| View and pull query efficiency | 2 | The phone pages by primary key over unindexed date windows (D2). Material balances scan the whole org ledger (D3). |
| Write-path overhead | 3 | Audit trigger now runs `minimize_audit_snapshot` up to 4 times per update (D6). Sync handlers are cheap. |

Findings, worst first:
- **D1 High** RLS helpers run per row: `material_transactions` (`20261020100000:87`), `attendance_entries` (`20261021120000:224`, `20261026100000:39-51`), advances and cash (`20261129100000:210-219`). Helpers are defined at `20261129100000:34-57`. Fix is a policy rewrite to a set form, not an index. Needs `EXPLAIN` and the RLS test suites before any change.
- **D2 High** Phone pull `apps/mobile/src/sync/supabase-mirror-source.ts:130-154` pages by key with a date window and no site filter. Missing: `attendance_entries (attendance_date)`, `worker_advances (paid_on)`, `cash_entries (entry_date)`, `daily_reports (author_id, report_date)`.
- **D3 High** `material_balances` and `material_alerts` (`20261020100000:207-236`) group the whole org ledger on each `/overview` load (`overview/page.tsx:83`). Proposed: `material_transactions (material_id) include (kind, quantity, occurred_on)` and `materials (org_id)`.
- **D4 Med** `site_exceptions` (`20261026110000:16-78`) and the attendance list filter by date with no matching index. Proposed: `attendance_days (org_id, attendance_date desc, id)` and `site_visits (org_id, attendance_local_date(check_in_at))`.
- **D5 Med** Audit export pages by `org_id, id` (`export/supabase.ts:26-29`); purge deletes by `occurred_at` (`20261016170000:126`). Proposed: `audit_log (org_id, id)` and `audit_log (occurred_at)`.
- **D6 Med** `write_audit` (`20261205160000:55-79`) plus a CHECK (`:93-96`) call `minimize_audit_snapshot` up to 4 times per update, on 24 tables. The CHECK looks redundant while the trigger is the only writer. Changing it is a security decision (ADR-071), so ask first.
- **D7 Med** `daily_report_status` (`20261128140000:9-30`) counts photos with a correlated subquery that runs two RLS checks.
- **D8 Med** Advance totals filter `org_id` plus `paid_on`. Proposed: `worker_advances (org_id, paid_on)`.
- **D9 Low** Workers list sorts by `worker_code_sort_key` with no index, and `ilike '%q%'` cannot use a btree.
- **D10 Low** `purge_closed_tenant` (`20261206090000:225-248`) seq-scans many tables. Operator only. Skip unless purge is slow.
- **D11 Low** `attendance_entries_site_idx` repeats the prefix of `unique(site_id, date, worker_id)`. Dropping it saves write cost on the hottest table.
- **D12 Low** Policies call `auth.uid()` directly, not as `(select auth.uid())`. Small per-row cost.
- **D13 No change** Unindexed foreign keys to `auth.users` do not matter here.
- **Verified OK** Helper lookups use `memberships` and `site_assignments` unique indexes. `sync_push` uses one savepoint per record, 100 records at most. All views are `security_invoker`.

## Crash reporting

Finding: **none**. No Sentry, Bugsnag, Crashlytics or similar in `apps/*/src`, `package.json` or `app.json`. Web has `error.tsx` and `global-error.tsx` that only show a message. Mobile has an Expo Router `ErrorBoundary` (`app/_layout.tsx:29`) that shows a retry screen. Nothing is sent anywhere.

Proposal (needs an ADR and your decision, no code before): recommend **Sentry free Developer plan** (5k errors a month) for both apps, DSN only in Vercel and EAS environment variables, `sendDefaultPii: false`, a `beforeSend` that drops request bodies, breadcrumbs, user email and any worker name or phone, and no session replay. Alternative: a small own `client_errors` table, which is a new table and risks looking like a tenth module. Check against ADR-071 and docs/SECURITY.md before any code. Not installed; no ADR written yet.

## Fix plan (max 3 PRs, for approval)

1. **Web (`fix/web-streaming-and-queries`):** `getClaims()` in `getAuthUser`; per-route `loading.tsx` plus `<Suspense>`; combine W1–W3 awaits; scope `landing.css` and `v2-form.css`; smaller attendance default page. Measure: first-load JS, build, TTFB on a signed-in session.
2. **Mobile (`fix/mobile-polling-and-sqlite`):** focus and AppState gate for all polls, `SyncBar` subscribe, prune `synced` outbox rows, `site_id` column plus `(author_id, entity, seq)` index (client migration), per-site loop to one query, chunked pull inserts, `quick_check` only after crash or migration, avatar `file://`. Measure: poll queries per minute, `readToday` time, cold start (needs device).
3. **DB and crash ADR (`chore/perf-db-indexes-crash-adr`):** one new migration with the D2, D3, D5 and D8 indexes (and D4 if `EXPLAIN` agrees), drop D11, plus the crash-reporting ADR. D1 (RLS rewrite) and D6 (audit CHECK) are **not** in this PR: they change security behaviour and need their own ADR and review. No library installed until you decide.
