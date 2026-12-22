# Mobile API audit (apps/mobile)

Date: 21 Dec 2026. Scope: every call the Android app makes to Supabase. Read-only audit; nothing fixed yet.

## Checks run

| Command | Result |
| :-- | :-- |
| `npx pnpm@9.12.0 typecheck --filter=mobile` | pass |
| `npx pnpm@9.12.0 lint --filter=mobile` | pass |
| `npx pnpm@9.12.0 test --filter=mobile` | pass: 127 suites, 1478 tests |

Turbo served typecheck and lint from cache (same inputs as the last run).

## What was checked

- Pull (mirror) reads: `site_details`, `material_balances`, `worker_roster`, `approved_attendance_days`,
  `attendance_month_entries`, `worker_advance_lines`, `cash_entries`, `daily_report_status`.
  Every view, column and filter matches the newest migration.
- Owner today: `memberships`, `site_directory`, `daily_report_status`, `site_exceptions`. Columns match.
- RPCs: `sync_push(p_batch)`, `register_push_token(p_token)`, `unregister_push_token(p_token)`,
  `prepare_my_account_deletion()`, `delete_my_account()`. Names, args and grants match.
- Auth: password sign-in, Google PKCE, sign-out, change password, session restore offline.
- Storage: `report-photos` (insert policy via `report_photos` + `can_attach_report_photo`), `avatars`.
- Outbox: claim, verdicts, release, retry, replay. Server handlers for `material_transactions`,
  `worker_advances`, `cash_entries` answer a same-content replay as `accepted`, so a lost
  response does not create a false conflict or a double entry.
- Types: `packages/types` holds only `AppRole`. There is no generated `Database` type (see M4).

## Bugs found

Severity: **blocks pilot** · **wrong data** · **minor**.

### B1. Project managers get the capture app, but the server refuses their records

**Fixed in PR #427** (option b: a PM gets the read-only phone view; the server rule is unchanged).

- File: `apps/mobile/src/auth/role.ts:182` (`captureAccessFor`).
- Server: `can_record_on_site` (newest in `supabase/migrations/20261129110000_sites_approval.sql`)
  allows only `m.role = 'supervisor'`. DECISIONS says "Only the assigned supervisor records".
- What breaks: a project manager opens the phone app, marks attendance, checks in, files a report.
  Every record comes back `rejected` (`permission_denied`). The PM sees "needs fix" on all of them.
- Role: `project_manager`.
- Severity: **wrong data** (blocks pilot only if a pilot user is a PM).
- Fix: decide the PM's phone role. Either (a) send PMs to the web like owners and accountants, or
  (b) give PMs a read-only phone view and hide capture screens. Needs a short ADR note on ADR-050.

### B2. A photo may be marked "refused" for good when the server says the token is bad

- File: `apps/mobile/src/reports/photo-device.ts:122`.
- What breaks: any 4xx except 401/408/429 becomes `refused`, and the photo never uploads again.
  Supabase Storage reports an expired or invalid JWT with status code 400 (`InvalidJWT`), not 401.
  `getSession()` refreshes a token near expiry, so this mostly hits a phone whose clock is wrong.
- Role: supervisor. Case: auth expiry, wrong phone clock.
- Severity: **wrong data** (photo stays on the phone, never reaches the report). Unsure: confirm
  the exact error body against the live Storage once.
- Fix: treat a body with `error`/`code` `InvalidJWT` (or message containing `jwt`) as `retry`.
  Add a test case beside `photo-device.test.ts:242`.

**Fixed in PR #430** (a body naming `jwt` is retried; the exact Storage error body was not checked against live Storage).

### B3. Sign-out while offline leaves this phone's push token on the old user's profile

- File: `apps/mobile/src/notifications/push.ts:53` and `:56-58`; called from `apps/mobile/src/auth/app-auth.ts:57`.
- What breaks: the token is removed from the phone before the RPC. If `unregister_push_token`
  fails or takes over 3 s, it is never tried again. The phone keeps getting the old user's
  notifications (site names, report status) until someone else signs in on it.
- Role: any. Case: network fail at sign-out, shared phone.
- Severity: **minor** (privacy on shared phones).
- Fix: keep the token in a "to unregister" key and retry it on the next sign-in, before
  `register_push_token`. Or accept and document it.

**Fixed in PR #430** (the token waits in a pending key and is retried on the next sign-in; it cannot clear another person's token, because the server call only touches the caller's profile).

### B4. Google-only users cannot delete their account or change password on the phone

- Files: `apps/mobile/src/auth/app-auth.ts:101` (`checkPassword`), `apps/mobile/src/auth/delete-account.ts:8-12`.
- What breaks: both screens check the password first. A Google-only user has none, so they see
  "wrong password". `prepare_my_account_deletion` also requires a password sign-in in the
  last 5 minutes (`PT401`), which `refusal()` maps to plain `failed`.
- Role: any user who signed up with Google.
- Severity: **minor** (invited supervisors use email and password).
- Fix: hide both actions for users without an `email` identity and point them to the web;
  map `PT401` to its own message.

**Fixed in PR #430** (hidden when the account has no email identity; `PT401` has its own message).

### B5. Owner today shows sites waiting for approval as "not filed"

- File: `apps/mobile/src/overview/owner-today.ts:53` and `:71`.
- What breaks: `site_directory` has no `approval_status`, so a PM's pending or rejected site
  with `status = 'active'` is listed as not filed. Nobody can record on it.
- Role: owner.
- Severity: **minor**.
- Fix: read `site_details` (it has `approval_status`) and filter `approval_status = 'approved'`.

**Fixed in PR #431** (reads `site_details`; only approved, active sites are listed).

### B6. Owner today counts at most 2000 exceptions

- File: `apps/mobile/src/overview/owner-today.ts:55`.
- What breaks: with more than 2000 rows for the day, the attention count is silently low.
- Severity: **minor** (unlikely at 2–20 sites).
- Fix: none now; or ask PostgREST for a count per site.

**Fixed in PR #431** (one exact count per site, no row limit; no new view).

### M4. No generated database types

- File: `packages/types/src/index.ts` (only `AppRole`). Every mobile query uses an untyped
  `SupabaseClient`, so a wrong column or RPC name passes `tsc` and fails only at run time.
- Severity: **minor** (no bug today; all names checked by hand above).
- Fix: generate `packages/types/src/database.ts` from the schema and type the client.

**Fixed in PR #432** (`pnpm gen:types`; the client is typed; two type errors fixed, listed in the PR).

## Sync payloads vs server handlers

All 10 entities in `sync/entities.ts:4` match the list in `sync_push`
(`20261129130000_sync_material_requests.sql:81`). For every entity, the keys, JSON types, enums,
units (paise, milli, hundredths) and date limits match. The phone's IST date checks are always
stricter than the server's UTC + 1 checks. When an answer is lost, the resend comes back `accepted`
for all 10, so it does not create a false conflict or a double entry. All 10 allow only an assigned
supervisor (`can_record_on_site`). Advances and cash also allow owners and accountants.

### B7. Opening stock can be saved when the server will refuse it

- Files: `apps/mobile/src/materials/kinds.ts:11` (`opening` under "More"), `apps/mobile/src/materials/movement.ts:126-139`
  (no check). The screen is `SiteMaterialsScreen.tsx:290`.
- Server: `apply_material_transaction`, `20261201100000_material_ledger_date_and_opening.sql:66-69`,
  plus the unique index `material_transactions_one_opening`. An opening on a material that already
  has any movement raises 22023, which becomes `rejected` / `invalid_input`.
- What breaks: a supervisor records a receipt or usage, then adds opening stock. Or they add a second
  opening. It saves offline, then is refused after sync. The balance shown before sync is wrong.
- Role: supervisor.
- Severity: **wrong data**.
- Fix: offer `opening` only when the material has no movement in the mirror (balance from the server
  has `transaction_count = 0`, or add that column to the pull) and no queued movement in the outbox.
  Refuse it in `buildMovement` with a clear message.

**Fixed in PR #429** (phone reads the mirror balance and outbox; a balance back at exactly 0 after movements is still offered, and the server refuses it).

### B8. Fixing a refused check-in puts the reason on the wrong leg

- File: `apps/mobile/src/attendance/visit-store.ts:66-77` (`resendWithReason`).
- What breaks: the reason goes on the latest leg only. If a check-in was refused for a missing
  outside-geofence reason, and the check-out was already saved, the reason lands on the check-out.
  The check-in is refused again.
- Role: supervisor. Case: check-in outside the geofence without a reason, then a check-out.
- Severity: **minor**. Not tested by hand; from code reading.
- Fix: put the reason on the leg the server named in its reject reason, or ask for both.

**Fixed in PR #429** (the server reject does not name a leg, so the phone picks the leg outside the fence that has no reason).

### Lower-risk notes (no fix proposed)

- `attendance_corrections`: say the first send was saved but its answer was lost. If the user then
  edits before resending, the server answers `conflict` / `different_correction`. This is narrow.
- `material_requests`: a replay after the supervisor lost site access gets `permission_denied`
  instead of `accepted`.
- `daily_reports`: say an edit with a reason was saved but its answer was lost, and a manager then
  sent the report back. The replay would quietly resubmit it. This is very narrow.
- The `sync_daily_reports` handler has no YYYY-MM-DD check on `report_date`, though the other
  handlers do. The phone always sends a valid date, so this only needs a server-side hardening.
  **Fixed in PR #432** (migration `20261222100000`).

## Not covered

- No live calls against production. RLS was read from migrations, not run as each role.
- The "supervisor sees no sites" problem (`docs/prompts/supervisor-sites-not-syncing.md`) is
  another session's task. Nothing in the pull code here explains it: the view, filters and
  parsers match the schema. Likely causes are data (no `site_assignments` row, site not approved).
