# Features — the single source of scope

**This file decides what is in scope.** The MVP is the nine modules below. ADR-092 adds the
add-ons listed under "SiteSetu parity". If a feature is not here, it is not in scope. A PR that adds a feature must update this file in the same PR.

Status: `⬜ not started` · `🟡 in progress` · `✅ done` · `⛔ blocked`

---

## The nine MVP modules

| # | Module | Owner | Status | What it owns |
| :-- | :-- | :-- | :-- | :-- |
| 1 | **Identity & Access** | Manish | 🟡 | `organizations`, `profiles`, `memberships`, `invites` |
| 2 | **Sites** | Manish | 🟡 | `sites`, `site_assignments` |
| 3 | **Workforce** | Manish | 🟡 | `workers`, `worker_site_assignments`, `worker_wage_rates` |
| 4 | **Attendance & Site Presence** | Manish | 🟡 | `site_visits`, `attendance_days`, `attendance_entries`, `attendance_corrections` |
| 5 | **Daily Reporting** | Anuradha | 🟡 | `daily_reports`, `daily_report_revisions`, `report_photos`, `site_work_items` |
| 6 | **Materials & Inventory** | Nikhil | 🟡 | `materials`, `material_transactions` |
| 7 | **Wage Summaries** | Manish | 🟡 | `wage_periods`, `wage_lines`, `wage_line_days`, `wage_adjustments`, `wage_period_reopens` |
| 8 | **Offline Sync** | Nikhil | 🟡 | device SQLite outbox, `sync_push` |
| 9 | **Audit, Retention & Guards** | Anuradha | 🟡 | `audit_log`, `purge_log`, `rate_limit_counters` |

---

## Build order

Dependencies decide this, not preference. **Do not start a module before the ones
it depends on publish their interface.**

### Weeks 1–2 · Foundation
Everything depends on these. Nothing else starts cleanly until they exist.

- [ ] Monorepo + Turborepo running, CI green on an empty app — *all four*
- [ ] **Identity & Access** — org, membership, 4 roles, RLS predicates — *Manish*
- [ ] **Sites** — sites, geofence, supervisor assignment — *Manish*
- [x] **Audit, Retention & Guards** — the generic audit trigger — *Anuradha*
- [x] Mobile app shell + test harness — *Nikhil*

### Weeks 3–6 · Field capture
These do not touch each other's tables, so they run in parallel.

- [ ] **Workforce** — workers, wage rates, CSV import — *Manish*
- [ ] **Attendance & Site Presence** — check-in, geofence, roster, corrections — *Manish*
- [ ] **Daily Reporting** — report, photos, blockers, safety flag — *Anuradha*
- [ ] **Materials & Inventory** — stock ledger, balances, alerts — *Nikhil*
- [ ] **Offline Sync** — outbox, `sync_push`, per-record verdicts — *Nikhil*

### Weeks 7–8 · Close the loop

- [ ] **Wage Summaries** — approved attendance → wage summary — *Manish*
- [ ] Dashboard and attendance-day approval — *Manish + Anuradha*
- [ ] CSV exports — *Anuradha*
- [ ] Hardening, offline test day, pilot readiness — *all four*

---

## Feature detail by module

Each row is a P0 from `docs/PRD.md`. Tick it only when it is merged **and** tested.

### 1 · Identity & Access
- [ ] Create an organisation with name, timezone, currency (INR)
  *#139: the dashboard's Create organisation is a three-step form (name, timezone defaulting to Asia/Kolkata with INR shown fixed, review) that passes `p_timezone` to `create_organization`. `org-form.test.ts` and `dashboard/actions.test.ts` cover an empty or over-long name, a refused timezone, the default and the happy path. Unticked until smoke test S2 runs against the team project.*
- [ ] Sign in with email + password and a verification link
  *Web sign-in merged (#51); mobile sign-in in #56 (ADR-031). The phone captures for supervisors only; owners, project managers and accountants get a read-only view and alarsio.com (ADR-050). Unticked until both run end to end against the team project (#58).*
- [ ] Reset a forgotten password with an email link (web)
  *Covered by ADR-004 (email + password), so no new ADR. Uses Supabase's reset email and `/auth/confirm?type=recovery`; no table or function change. Unticked until the Reset Password email template is set (docs/DEPLOY.md) and a reset runs end to end against the team project.*
- [ ] Invite a team member by email or copyable link
  *Database side in #42: `invites`, `create_invite`, `accept_invite`, `revoke_invite` (ADR-019). Unticked until the web pages (#52) run end to end against a real project. Only the invited email can accept (ADR-065, #298): retest on the live site once the migrations are pushed.*
  *`org_member_names()` (ADR-044) lists members' names and roles for managers, for Sites web (#78). No row changes.*
- [ ] An owner changes a member's role and resends an invite; the only owner cannot be lowered
  *Unticked until merged and smoke-tested against the team project. ADR-059 provides `change_member_role`, `resend_invite` and a last-owner guard. ADR-069 restricts membership writes to these Identity paths, retires invites when membership changes, and prevents acceptance from changing an existing member's role.*
- [ ] An owner removes a member; their site assignments close and access ends at once
  *ADR-060: `remove_member`, `site_assignments` no longer points at `memberships` (insert-time member check instead), open assignments close when the member row is deleted. Unticked until merged and smoke-tested against the team project.*
- [x] A project manager and an accountant see only the sites they are assigned to; the owner sees all
  *ADR-061: `has_site_access` and `can_review_site` need an assignment, new `can_manage_site`, a trigger that assigns a project manager to a site they create, advances and cash follow assignment for an accountant, and a backfill that assigns everyone today. Unticked until merged and smoke-tested against the team project.*
- [ ] A person edits their own name and phone on the phone
  *ADR-068: `profiles.phone` (same check as `workers.phone`) and `update (full_name, phone)` for the own row; no function. Profile on the phone shows both and an Edit form, online only. Unticked until merged and smoke-tested on a phone, per role.*
- [ ] A person adds, changes and removes their own profile picture on the phone
  *ADR-067: private `avatars` bucket (512 KB, JPEG), one file at `<user_id>/avatar.jpg`, four policies on the full path, no table or column. Gallery only, online only, a copy kept in encrypted device storage and cleared on sign-out, initials as the fallback. Colleagues do not see it. Unticked until merged and smoke-tested on a phone, per role.*
- [ ] A person deletes their own account from the phone
  *ADR-066 and ADR-069: `delete_my_account()` preserves the Auth UUID and ledger history. It requires a live recent password session, checks that Storage removed the avatar, closes assignments, removes access and revokes sessions while clearing account identifiers. A sole owner is refused. Unticked until staging verifies the hosted Auth and Storage flow and the phone is smoke-tested per role.*
- [ ] A public web page, `/delete-account`, explains account deletion in English and Hindi, and how to ask by email
  *ADR-066, spec item 5. Static: no sign-in, no RPC, no new table. Steps match the phone, lists what is removed and what stays (audit 3 years), the sole-owner rule, and a `mailto:` to `SUPPORT_EMAIL`. Linked from the footer and the privacy page. Email requests are checked by reply to the account's email and done by hand. Unticked until live on alarsio.com.*
- [x] Four roles enforced by RLS: `owner`, `project_manager`, `supervisor`, `accountant`
- [x] A supervisor sees only sites assigned to them

### 2 · Sites
- [x] Create and edit a site: name, address, map pin, geofence radius
- [x] Assign and unassign supervisors
  *#463: people invited but not joined are listed on the site page with the reason they cannot be picked yet.*
- [x] Site status: planned, active, paused, completed, archived
- [x] An archived site is read-only
- [x] A project manager's new site waits for the owner to approve or reject it; a waiting or rejected site takes no records
  *ADR-062. The tick is for the database rule only, proven by `sites_approval_test.sql`: `review_site()` is owner-only, a rejection needs a reason, a pending site takes no attendance, report or material movement. The owner's buttons on the web and the phone's "Waiting for owner approval" label (#463) are covered by unit tests only; no human has tried them on a real device. Advances and cash entries by an accountant on a pending site are not blocked.*

*Web screens for the first, third and fourth rows (list, create, edit, status, archive behind a confirm
step) are in #78 PR 1 (ADR-034). The ticks above come from the database suites and are unchanged: the
screens are covered by unit tests of their actions and input rules, and have not been run against a real
Supabase project. Assigning and unassigning supervisors from the web, with the assignment history, is the
second half of #78 (ADR-046): it reads names through `org_member_names()` (ADR-044), the second row's
tick is unchanged, and the screen is covered by unit tests only.*

*Sites also publishes the read-only views other modules read it through: `site_geofence` (ADR-021)
and `site_directory` (ADR-025), plus `site_details` (#49, ADR-028), which the phone's offline mirror
will read once #71 stops reading `sites` directly. No row is ticked for it: it adds no user feature.*

### 3 · Workforce
- [x] Add a worker: name, trade, pay type, rate
- [ ] Bulk import workers from CSV or Excel, keyed on worker code
  *Import page in #57 (ADR-027). Pay type is locked once a rate exists and a blank phone keeps the stored one (ADR-011 W11, W12). Unticked until it runs against the team project (#58).*
- [x] Effective-dated wage rates — never overwrite, always add
- [x] Assign workers to sites

*An accountant reads the organisation's workers, so rates have names (ADR-011 W10).*

*Worker screens (#60, restored in this PR): `/workers` adds a worker, `/workers/<id>` edits one, adds an effective-dated wage rate, assigns and unassigns sites, and removes personal details. #60 was merged into #57's branch after #57 had already merged, so it never reached `main` until now. No row changes: the screens have not run against the team project (#58).*

*Attendance reads the roster through `worker_roster` (migration `20261017110000`, renamed from a duplicate version in #44). No row changes.*

*A new worker now gets the next code, `W001`, `W002`, … (ADR-055, #261): the Add worker form has no code field, and a trigger fills it. Import still takes codes from the file. No row changes: not run against the team project (#58).*

*A phone is now required (ADR-056, #262): the Add and Edit forms ask for it, and `import_workers` refuses a new worker without one. Old workers with no phone are flagged "Missing" in the list. No row changes: not run against the team project (#58).*

*The worker list orders numeric `W` codes before taking each page, so `W2` comes before `W10`.
Other formats use text ordering. Stored codes and the import format stay the same.*

### 4 · Attendance & Site Presence
- [ ] Check in and check out; location captured only on that tap
- [x] Outside the geofence asks for a reason, never silently accepts
- [ ] Mark everyone present in one tap, then change exceptions
- [x] Half-day, leave, overtime hours, per-worker note
- [x] A correction keeps the old value, the new value and the reason
- [ ] Manager approves or rejects a day

*Database side of capture is in #28 (ADR-021): `site_visits` with the geofence, `attendance_days`,
`attendance_entries` and `mark_all_present`. Two rows are ticked because the database refuses the
bad case and stores the values (tested). "Check in and check out" stays unticked because location
captured only on that tap is device behaviour, and "mark everyone present in one tap" because the
tap is a screen and offline mark-all is phone code.*

*Overtime (#409, ADR-090): "OT" on a worker's card in the day register adds hours in two taps, and web `/overview`
and the phone owner card show each site's overtime hours for the day. No migration; wages already pay it (ADR-035).
Not yet seen on a phone or against the team project (#58).*

*Month register (#410): the owner or an accountant picks a site and month on web `/wages` and downloads an Excel
file, one row per worker and one column per day (`P`, `H`, `L`, `A`, `+n` overtime hours) with totals. It reads
`site_directory`, `worker_roster` and `attendance_month_entries` as the signed-in user and carries no amounts.
No migration. `register.test.ts` and `register/route.test.ts` cover it; no file has been opened in Excel itself
and it has not run against the team project (#58).*

*Labour contractors, part 1 (#408, ADR-091; migration `20261226100000_labour_contractors.sql`): on web `/workers`
the owner or project manager adds contractors and moves ticked workers into a gang. Attendance entries and advances
keep the gang they were saved with. `labour_contractors_test.sql` covers it. The phone and the ledger follow.*

*Labour contractors, part 2 (#408, ADR-091; phone database step 26): the phone day register has a chip per gang.
Picking one lists that gang and marks it present in one tap, offline, through the normal attendance outbox. Needs
a new APK, built after the part 1 migration is on production.*

*Labour contractors, part 3 (#408, ADR-091; migration `20261226110000_contractor_ledger.sql`): web
`/wages/contractors` shows working days, earned, paid and balance per contractor, records and cancels payments, and
shows a hidden user days only. Wage lines show each worker's gang. `contractor_ledger_test.sql` covers it.*

*Corrections, review and the approved-day lock are in #28 PR 2 (ADR-030). "A correction keeps the
old value, the new value and the reason" is ticked: `attendance_review_test.sql` proves the database
stamps the old value, stores the new one and a mandatory reason, and never lets the row be edited,
except the one review move, or deleted. "Manager approves or rejects a day" stays unticked:
`review_attendance_day` and the lock (an approved day's entries change 0 rows, a late write raises
`PS409`) are tested, but the row is a manager's action; its web screen is #80 (ADR-039, below).*

*The published views are in #28 PR 3a (ADR-032): `approved_attendance_days`, which Wage Summaries
(#61) reads, and `site_exceptions`, the reviewer's list. `attendance_views_test.sql` proves both, and
that an accountant reads every approved day of their organisation and nothing open or rejected. No
row above names a view, so none is ticked by it.*

*The four sync handlers are in #28 PR 3b (ADR-033), which closes #28. `sync_attendance_test.sql`
proves the server side of offline capture. "Check in and check out; location captured only on that
tap" and "Mark everyone present in one tap" stay **unticked**, because both need the phone screens
(#79).*

*Nobody reviews a day they recorded or a correction they proposed (#80 AC 3, ADR-040): both review
functions answer `42501`. `attendance_self_review_test.sql` makes a supervisor a project manager and
proves the refusals and that other reviewers still work. "Manager approves or rejects a day" stays
**unticked**: the web screen (PR #100) has not been driven against a real Supabase project.*
*The web review is #80 (ADR-039): `/attendance` lists what needs a look and `/attendance/[id]` shows a
day with its entries, exceptions and corrections, where an owner or project manager approves or rejects
it and each pending correction through the two published functions. Unit tests and action tests with a
mocked client prove the filters, the ordering, the rules for drawing a button (not the page itself), the
reason rules and the SQLSTATE messages. "Manager approves or rejects a day" stays **unticked**: the screen has not been driven against a
real Supabase project. "Nobody reviews a day they recorded" is enforced by both functions since #101
(ADR-040, above), not only by hidden buttons.*
*The phone's check-in and check-out are in #79 PR 1 (ADR-034): the sites list, the location permission
flow, the geofence estimate, the outbox save and the per-record status, with `SiteAttendanceScreen.test.tsx`
and `attendance-offline.test.ts` (airplane mode, end to end, with a fake transport). "Check in and check
out; location captured only on that tap" stays **unticked** on purpose: the tests use a fake location
provider, and the phone's real permission prompt and GPS have not run on a device against the team project
(#58).*
*The day register is #79 PR 2 (ADR-048): mark everyone present, per-worker exceptions, corrections on an approved
day, the approved day read-only once the server has said so, and a late edit shown as needs attention, through
the outbox, with `register-store.test.ts` (airplane mode, end to end). "Mark everyone present in one tap" stays
**unticked**: it has not run on a device or against the team project (#58).*
*The approved-day mirror is #127 (ADR-049): the phone copies the last 7 days of `approved_attendance_days`
(which now ends with `entry_id`), so an approved day is read-only before the first edit and a worker with
no local entry shows the server's approved status. The `locked` answer still covers a phone that has not
pulled. `pull.test.ts`, `register-store.test.ts` and `DayRegisterScreen.test.tsx` cover it, and
`attendance_views_test.sql` covers the new column. No row changes: "Mark everyone present in one tap" and
"Manager approves or rejects a day" stay **unticked** until smoke tests S8 and S9 (`docs/DEPLOY.md`) pass
against the team project (#58), after the `entry_id` migration is pushed.*
*The worker month is #234 (ADR-053, PR #235): a supervisor opens one worker's month on the phone with no signal,
sees each day's mark and a summary (present, half days, leave, absent, not marked, payable days, overtime), and
marks or changes a day through the day register's save path. The phone copies this and last month from the view
`attendance_month_entries` (device migration 9). `month.test.ts`, `month-store.test.ts`, `pull-month.test.ts` and
`WorkerMonthScreen.test.tsx` cover it on a test database. The view itself is PR #245 (migration
`20261126100000_attendance_month_entries_view.sql`, `attendance_month_view_test.sql`): it has `note` last, and must be
pushed to the team project before a phone has month rows. No row changes: it is not one of the rows above, and it
has not run on a device or against the team project (#58).*

### 5 · Daily Reporting
- [ ] File a report: headcount pre-filled, work done, blockers, safety flag, next-day plan
- [ ] Save as an offline draft
- [x] Photos optional, and never blocking submission
- [x] A submitted report cannot be changed quietly — edits keep history
- [x] Serious blockers flagged to managers on submit (in-app flag only; no push, email or SMS)
- [ ] A manager approves or sends back a report, with a comment
- [ ] Work targets per site, quantities done on the daily report, % done, daily quantity needed and "Behind"
  *#436, ADR-086 (migration `20261223110000_daily_reports_work_items.sql`, device migration 20). `work_items_test.sql`
  proves who may set targets, the quantity checks, the reason and revision after submit, and the progress sums.
  Unticked: not yet run on a phone (needs a new EAS build) or against the team project (#58).*
  *PRD P0, CUJ-5. Added with #114 (ADR-042). Before this, a manager could only mark a report reviewed (ADR-013 R5).
  `daily_reports_send_back_test.sql` proves who may send back, the reason rules, that a reviewed report stays
  final, and that only the author resubmits, with a reason and a revision naming the send-back.
  `sync_daily_reports_test.sql` proves a push with no reason never resubmits it (`conflict` / `sent_back`).
  The web's Send back form and the phone's resubmit have unit tests. Unticked: the web screen has not been driven
  against the team project (#58).*
  *The phone now learns of a send-back from a pull (#136, ADR-051: `mirror_report_status`, the author's own
  `daily_report_status` rows for 14 days) and shows "Sent back: <the manager's note>" on the report, its Today card
  and the unfinished list until the resubmit reaches the server (#137). `pull.test.ts`, `report-store.test.ts` and
  `report.test.ts` cover it; not yet run on a phone (needs a new EAS build) or in smoke test S11.*
  *Mirroring the report's text (#267, ADR-057), so a web edit or another device shows on the phone: PR 1 (server)
  adds `work_done` and `next_day_plan` to `daily_report_status`; `daily_report_status_content_test.sql` proves who reads
  them. PR 2 (the phone, device migration 13) mirrors that text: where the outbox holds no record the screen shows the
  server's copy, a save reuses the server's id, and the form refills after a pull only while untouched. Covered by
  `pull.test.ts` and `report-store.test.ts`; not yet run on a phone (needs a new EAS build). "File a report" and
  "Save as an offline draft" stay unticked.*

*Managers read, filter and review reports on the web (#74, ADR-025): `/reports` lists
`daily_report_status` with flagged reports first, and `/reports/<id>` shows the report, its
edit history and photos, and calls `review_daily_report`. This is the surface for the
"flagged to managers" row above; no row changes because the database rules were already
tested. The pages need a run against a real project.*

*Server side of offline filing is in place (#63, ADR-022): `sync_daily_reports` and
`sync_report_photos` take a report, its edits and its photos from `sync_push`.*

*`sync_daily_reports` refuses a `report_date` that is not `YYYY-MM-DD`, like the other handlers
(`20261222100000`; `sync_daily_reports_test.sql` covers `yesterday`, `2026-1-5` and a datetime).*

*The phone's report screens are in #81 PR 1 (ADR-036). `report-store.test.ts` and
`DailyReportScreen.test.tsx` prove a draft is saved to the outbox with no network, found again as
typed after the app reopens, and never shown as submitted before the server accepts it. "Save as
an offline draft" stays unticked until it runs on a phone against the team project (#58), as
Attendance's check-in row does (ADR-034). "File a report" also needs the headcount pre-filled
(next note).*

*The headcount pre-fill is in #109 (ADR-038). `headcount.test.ts`, `report.test.ts` and
`DailyReportScreen.test.tsx` prove a new report opens with the number of the user's own workers present
or on a half day for that site and day, says where it came from, keeps a saved report's own number,
counts nothing of another user's or a rejected entry, and is typed when the phone holds no attendance.
"File a report" stays **unticked**: no phone screen writes attendance entries until #79 PR 2
(mark-all, ADR-034 D2), and it has not run on a phone against the team project (#58).*

*The phone adds up to three photos to a saved supplier bill or payment request (ADR-088): saved offline and
encrypted, sent after the bill or request, never edited or deleted, and held for Wi-Fi when that setting is on;
unit and screen tested, not run on a handset. The web does not show these photos yet.*

*The phone takes report photos in #105 (ADR-037). "Photos optional, and never blocking submission" was already
ticked for the database; `photo-store.test.ts`, `photo-upload.test.ts` and `DailyReportPhotos.test.tsx` now prove the
phone side: a photo is compressed and saved with no network, the report saves and submits whatever the photos' state,
the file uploads only after its metadata is accepted and only under its author's session, and "On the server" is shown
only once the file is up. Not run on a phone or against the team project (#58), where the bucket policy is checked.*

*The owner's overview is in #112 (ADR-041), the dashboard half of the week 7–8 "Dashboard and attendance-day
approval" line. `/overview` shows every site for one day: report filed or not with its headcount, serious blocker
and safety badges, the day's attendance state, geofence flags, visits not closed, pending corrections and low
stock, sorted so what needs action comes first. It reads only published views. `overview_reads_test.sql` proves
what each read returns for every role and another organisation; `lib/overview/*.test.ts` prove the rows, the
order and the counts. That line stays **unticked**: the PRD's estimated wages are left out (ADR-041 D7), and the
page has not been driven against the team project (#58). No row above changes.*

*A sent-back report is shown on `/overview` as "Report sent back" (#116, ADR-043). #115 added the status after the page
was built, and the page dropped the row, so the site read "Report not filed". A sent-back report now counts as filed,
has its own "Reports sent back" tile, is not "waiting for a review", and ranks with what needs a look. A row the page
cannot read now fails the page instead of being dropped. `lib/overview/*.test.ts` and section 4 of
`overview_reads_test.sql` prove it. No row above changes.*

### 6 · Materials & Inventory
- [x] Define materials per site with unit and low-stock threshold
- [x] Record opening balance, receipt, usage, adjustment
- [x] Running balance computed server-side
- [x] Warn on low or negative stock; a reason is mandatory on adjustment
- [x] A supervisor requests material for a site, with no signal; the owner or a project manager approves or rejects it
- [x] Approving a request moves no stock

*Material requests (ADR-063) are proven in `material_requests_test.sql`: who may request and who may
decide, the reason on a rejection, a decision being final (only approved can then become sent), `sync_push` verdicts, the audit rows, and
that approving changes no balance and writes no movement. The phone screen and the manager's table are
unit-tested only (`request.test.ts`, `request-store.test.ts`, `SiteMaterialsScreen.test.tsx`,
`requests.test.ts`, `actions.test.ts`); no human has used them on a real device or browser. Both are
behind the owner's `material_requests` switch (#467, ADR-092). Since #476 the phone shows the office's answer (ADR-063 R8).*

*These rows are the database side (ADR-015, ADR-017), which `sync_push` and the web already use.
The manager's page, `/materials` (#82), defines and edits materials and shows balances,
alerts and the latest 100 stock movements of a site (read-only); the unit is fixed once a material exists.
The ledger refuses a movement dated more than 365 days ago, and an opening balance once the material
has other movements (ADR-017 follow-up).*

*The phone's record screen is in #82 PR 2 (ADR-047). A supervisor picks a site, then a material, and
records opening, receipt, usage or adjustment with no signal. It is saved to the outbox first and shown
as an estimate (the server balance at the last pull plus what that user has recorded since), never as
the balance; "On the server" appears only once the server accepted the entry. Below zero and at or
under the low-stock level are warnings that never stop a save. `movement.test.ts`, `estimate.test.ts`,
`movement-store.test.ts`, `materials-offline.test.ts` (the real outbox and sender, a fake network) and
the two screen tests cover it. No row above changes: the rows are the server side, and this screen has
not run on a phone or against the team project (#58).*

### 7 · Wage Summaries
- [x] Weekly or monthly period, using **approved attendance only**
- [ ] Shows rate, payable days, overtime, adjustments, total — nothing hidden
- [ ] Export to CSV and Excel, matching what the app shows
- [x] Accountant locks a period; **only the owner reopens**, with a reason

*The database side is ADR-035 and `wages_test.sql`: periods, calculation from `approved_attendance_days`, `worker_rate_on` and the
worker's pay type (read through Workforce's `worker_pay_basis`), lock (only after the period has ended), reopen with history,
adjustments (at most 10 lakh rupees either way), overtime capped at 8 paid hours a date across sites, and zero rows for a
project manager and a supervisor. No row's wording changed with the review follow-ups (#111), so none is ticked or unticked by them.
The pages are `/wages` and `/wages/[period]`. "Shows rate, payable days, overtime, adjustments, total" stays unticked
until it is seen on a screen against the team project (#58), and so does the export row: `lib/wages/summary.test.ts`
proves the CSV and Excel carry the screen's figures to the paisa (the Excel file is read back by `read-excel-file`),
but no file has been opened in Excel itself yet.*

### 8 · Offline Sync
- [x] Every field write saves locally first, with a device-generated id
- [x] Outbox keyed on (entity, record_id)
- [x] Status shown: pending, syncing, synced, failed, conflict, rejected
- [x] Never shows "submitted" before the server confirms
- [x] A repeated push creates no duplicate
- [x] One bad record does not block the rest of its batch

*The replay and poison-record rows are ticked by the handler contract test (#107, ADR-014):
`sync_contract_test.sql` runs the same checks over all seven handlers through `sync_push`.
Each entity's record pushed twice is accepted twice and stored once; a whole batch of all
seven pushed twice writes nothing the second time; an empty record (the missing-fields case)
between two good ones is rejected with a reason and leaves no row, while both good ones are
stored; and a single record with each field broken in turn gets a fixed code with no database
detail in the response. ADR-014 tied the no-duplicate guarantee to every handler, and all
seven now have one (Attendance's in #28 PR 3b, ADR-033). A bad record of any other kind is
checked one record at a time, not inside a batch. It has not run against the team Supabase
project (#58).*

*Proof so far, in `supabase/tests`, with the real handlers unless stated:*
- *Whole batch pushed twice, same answer, nothing written the second time:
  `materials_ledger_test` only.*
- *Daily Reporting is proven one record at a time (`sync_daily_reports_test`: a
  replayed draft, a replayed edit, a replay after losing the site).
  `sync_report_photos_test`: a photo sent before its report gets
  `retryable_error: missing_parent` and stores nothing, and report plus photo in one
  batch are both accepted.*
- *Attendance is proven one record at a time (`sync_attendance_test`): a replay
  writes nothing, a second phone with the same values is accepted, an edit or late
  entry on an approved day is `conflict: locked`, and a replay after unassignment is
  accepted.*
- *One bad record, real handler: the mixed batch in `sync_daily_reports_test`
  stores its two good reports and refuses the bad ones. The mixed batch in
  `materials_ledger_test` has no accepted record, so it is not poison-record proof.*
- *A handler that wrote a row and then failed is rolled back: proven with stand-in
  handlers only (`sync_push_test`), which also covers replay and one verdict per
  record at the router.*
- *On the phone: `outbox.test.ts` ("keeps one row per record…", "turns each verdict
  into its status") and `sender.test.ts` ("applies a mix of verdicts record by
  record").*

*Attendance's handlers also have their own replay and poison tests (`sync_attendance_test.sql`
[3.03] to [7.08] and [8.12]); the contract test above covers all seven handlers alike.*

*The home screen shows the signed-in user's sync status (#68): counts, an honest
sync line that never says "submitted", the conflict and rejected records with their
reason, and Sync now. Each capture screen shows each record's own status; "syncing" is
shown there as waiting to send, and in the summary as sending. A report, bill or request photo counts as
unsent until its file is uploaded, and as needing attention if the server refuses the file.*

*A write to a record a manager has already approved is answered `conflict` / `locked` by
`sync_push` (SQLSTATE `PS409`, from Attendance's approved-day lock, #96), so a stale phone
shows it for review instead of retrying for ever. No Attendance handler exists yet (#28,
PR 3b), so no row above changes.*

### 9 · Audit, Retention & Guards
- [x] One generic trigger writing `audit_log` across every privileged table
- [x] Audit log is append-only
- [x] Removing a user or worker never deletes history
- [x] Audit log readable by the owner only; retention purge with a 3-year floor, logged in `purge_log`
- [x] Minimized audit snapshots with coarse GPS and historical redaction. The export includes event metadata.
- [ ] Tenant closure and retention jobs enabled on the hosted project. Audit, Retention & Guards owns the operator runbook and verifies the deadlines (ADR-071). [Retention runbook](RETENTION.md)
- [x] Per-user rate limit (`enforce_rate_limit`) for `sync_push` and invites
- [ ] A customer can export all of their own data
- [ ] Team-only organisation usage page at `/staff/usage`, counts only, access decided in the database (ADR-052; internal tool, not a customer feature)

*Audit coverage is proven, not assumed (#72, ADR-024): `audit_coverage_test.sql` fails
CI if any table except the three logs lacks `write_audit()` after every row change, and
`schema_guards_test.sql` does the same for RLS, invoker views, pinned definer functions,
client delete grants and anon grants.*
*The owner export is in place (#76, ADR-026): `/export` downloads one ZIP of a CSV per
table, read under the owner's RLS and rate-limited to 5 an hour (`export_org_data`).
`tables.test.ts` and `data_export_test.sql` prove every table is listed and readable.
Unticked until a download runs end to end against the team project (#58), as with invites.*

---

## Web landing page (not a module)

*The public page at `/` (docs/DESIGN.md v2.1): a hero with two screen mocks, problem, six features, four
role cards, five steps beside the honest-sync card, a sample-site heatmap, four data guarantees, eight FAQ
rows and a closing call to action, inside a header with a full-screen menu and a four-column footer.
`/download` explains installing the pilot APK. The main button, "Book a demo", goes to `/demo`: a four-question
enquiry form (name, mobile, city, active sites; company and contact way optional) that emails `ENQUIRY_TO_EMAIL`
and stores nothing. Public pages do not link to sign-in. There is no public sign-up: pilot accounts are set up after a demo, and only invite links open `/sign-up`. It owns no
table and reads no data; a signed-in visitor goes to `/dashboard` as before. Every claim on it is a row
above, and its only price is the figure labelled illustrative in the pricing FAQ; mock and heatmap figures are labelled sample data. Under reduced motion or
without JavaScript it is a still, complete page. `lib/landing/content.test.ts` proves the copy rules and
`lib/landing/sample-site.test.ts` the heatmap data. It adds no row and ticks none.*

*Post-MVP (after 15 Nov 2026): raise the website to Powerplay-level polish (demo-first, enquiry form, proof).
See `docs/research/powerplay-2026-11.md`.*

---

## Worker advances (proposed, not a module)

*Advances are #239 (ADR-054) and are not one of the nine modules until the team agrees. `apply_worker_advance` records
an advance or a reversal, and a reversal must keep the advance's own day (migration
`20261128100000_advance_reversal_same_day.sql`). The view
`worker_advance_lines` (migration `20261128110000_worker_advance_lines.sql`, `worker_advances_test.sql`) gives other
modules one row per advance or reversal, so Wage Summaries and the phone mirror read a published view and not the
ledger table. It adds no row and ticks none.*

---

## Site cash book (proposed, not a module)

*The cash book is #258 (ADR-058) and is not one of the nine modules until the team agrees. Server side: `cash_entries`
(append-only), `apply_cash_entry`, `sync_cash_entries` and the views `cash_book_totals` and `cash_book_days` (migrations
`20261128150000_cash_entries.sql`, `20261128160000_sync_cash_entries.sql`, `20261213100000_cash_book_days.sql` and
`20261216120000_cash_entries_office_tag.sql`; test `cash_entries_test.sql`). Each entry is tagged `site` or `office`; an office entry stays in the book but does not move the site's box (ADR-085). The phone screen
is a second PR. It adds no row above and ticks none. Party ledger, part 1 (ADR-085): `parties` and the append-only `party_entries` (bills, a credit), `apply_party`, `apply_party_bill`, the sync handlers and the views `party_balances`, `party_directory` and `party_ledger_lines`, in `20261223100000_party_ledger.sql` and `parties_test.sql`. Part 2 (ADR-085): `payment_requests`, `review_payment_request`, `undo_payment_request` and `sync_payment_requests` in `20261224100000_payment_requests.sql` and `payment_requests_test.sql`, with the view `payment_request_status`. Part 3, web (ADR-085): the owner and accountant page `/payments` in `apps/web/src/app/(app)/payments`, where a request is marked paid, declined or undone. Part 4 (ADR-088): `money_photos` and the private `money-photos` bucket in `20261224120000_money_photos.sql` and `money_photos_test.sql`. Server only; the phone and web come later. Part 5, web (ADR-085): on Today (`/overview`) the owner sees two cards, Payments waiting (count and total, from `payment_request_status`) and Owed to parties (by site, from `party_balances`). Both show today's figures, whatever day is selected.*

## Money control (proposed, ADR-085)

- [ ] **Site cash book · Nikhil.** Tag cash Site or Office. Office entries appear in the book and leave site cash unchanged. Record supplier bills on the phone, see what is owed, and reverse mistakes. A supervisor saves a payment request on a weak signal and sees the decision after sync. The owner or assigned accountant marks it paid, declines with a reason, or undoes both ledger entries together. Requests and payments are capped at what the site owes the supplier. Owner Today shows site cash and pending requests. Bill and request photos follow the first ledger and request releases.
- [x] **Identity & Access · Manish.** The owner can hide rates and amounts per user and limit back-date edits per user per site. The server enforces both. `0` means today only. The owner is exempt from the day limit. Keep the four roles.
  - #407 server side, step 1 (migration `20261222110000_site_assignments_backdate_limit.sql`, `backdate_limit_test.sql`): the column, `set_backdate_limit` and `check_backdate_limit`. Not ticked: no write path calls the check yet, and the phone and web reasons come later.
  - #407 step 2 (migration `20261222120000_back_date_limit_write_paths.sql`, `backdate_write_paths_test.sql`): attendance days, entries, corrections and `mark_all_present`, cash entries, advances and material movements call `check_backdate_limit`. `sync_push` reads the phone's `saved_on` and answers `rejected / outside_edit_window` (`PS410`). Still not ticked: the phone and web do not send `saved_on` or show the reason yet.
  - #407 step 3 (phone): `enqueue` stamps `saved_on` (the India day of the save) on attendance, cash, advance and material records. `sync.reason.outside_edit_window` says why a record was refused, in English and Hindi. Still not ticked: the web does not show the reason or set the limit yet.
  - #407 step 4 (web): the advances action says why a back-dated advance was refused (`PS410`). The owner sees each person's limit on the site page and sets it with `set_backdate_limit` (`setBackdateLimit`). #407 is done except supplier bills, which wait for #415. The row stays unticked: hiding rates and amounts per user is a separate issue.
  - #406 step 1 (server, ADR-089; migration `20261225100000_identity_hide_amounts.sql`, `hide_amounts_test.sql`): `memberships.hide_amounts`, `set_hide_amounts` (owner only) and `can_see_amounts`; a hidden user reads no wage rates or wage amounts. Not ticked: cash, advances, bills, requests, web and phone follow.
  - #406 step 2 (server, migration `20261225110000_money_tables_hide_amounts.sql`, `hide_amounts_money_test.sql`): a hidden user reads no cash, advances, bills, payment requests or totals, and can still record them. Own photos stay visible to the person who took them. Not ticked: web and phone follow.
  - #406 step 3 (web): the owner hides or shows amounts per member on `/team`; a hidden user sees "Amounts are hidden" on wages, advances, payments and worker rates, and gets no wage download. Both migrations must be on production before the web deploy.
  - #406 step 4 (phone, device step 25): each pull asks `can_see_amounts`, drops cached money and keeps unsent records; money screens show `₹•••`, and the day slip leaves cash out.
- [x] **Audit, Retention & Guards · Anuradha.** The owner sees Pending and Checked edits or reversals in a queue drawn from the audit trail.
  - #438 (migration `20261224110000_audit_edit_reviews.sql`, `edit_reviews_test.sql`, ADR-087): the web page `/edits` and the Pending count on web Today, in English and Hindi. Owner only. Supplier bills are not in the queue yet, and the phone has no queue.
- [ ] **Daily Reporting · Anuradha.** Give each DPR work item a target quantity and show % done from reported quantities. Owner Today shows progress and missing reports.
  - Work items, quantities and % done are built (#436, above).
  - #437: web `/overview` and the phone owner card show "DPR not filled today" with the sites and their count, and each running item's % done and "Behind" mark (ADR-086 W5, W6; no migration). Unticked: not yet run on a phone or against the team project (#58).

---

## Owner asks a question (ADR-064, not a module)

*A chat box on the owner's overview, behind `FLAG_AI_ASK`: a question in Hindi or English, an answer from four read
functions over published views, as the signed-in owner. Read-only, owner only, 20 questions an hour per owner.
Built: four reads (`apps/web/src/lib/ai/reads.ts`), the route `POST /api/ai/ask`, the limit key `ask_ai` (migration
`20261130100000_rate_limit_ask_ai_key.sql`), the overview card, and tests with a fake model (no real call is made in
any test). A human has not yet tried it with a real key, so nothing is ticked.*

- [ ] A real owner asks one Hindi and one English question with a real `ANTHROPIC_API_KEY` and `FLAG_AI_ASK` on, and
      the answers match the screens — *Manish, with Anuradha*
- [ ] A project manager sees no card, and a direct POST from their session gets 403 — *Manish*

---

## After the MVP (Dec 2026)

The MVP is finished. These come from `docs/audit/core-features-2026-12.md`, one small PR each.

- [x] Phone: search box on long lists (day register, worker picker, sites, materials sites); hidden under 6 rows — *Manish*
- [x] Web: text search on Workers, Materials, Advances, Attendance, Reports (by site name) and Team — *Manish*
- [x] Web: profile page with phone, change password and delete account — *Manish*
- [x] Phone: change password inside the app — *Manish*
- [x] Google sign-in on web and phone, linked by verified email (ADR-074). Needs the Google and Supabase setup in `docs/google-sign-in-setup.md` — *Manish*
- [x] Push notifications (ADR-075): owners hear when a wage period is locked, authors hear when a report is sent back. Opt out in Settings. Needs `docs/push-notifications-setup.md` — *Manish, with Anuradha for reports*
- [x] Phone: a short tap and a press state on register marks — *Manish*
- [x] Phone: Report a problem in More opens a mail to support with the app version, Android, phone model and unsent counts (ADR-076); unit-tested, not run on a handset — *Manish*
- [x] Phone: Back, on cash, advances and material forms, asks "Leave without saving?" while text is typed (ADR-077); unit and screen tested, not run on a handset — *Manish*
- [x] Phone: when the server ends a session, Sign in says "You were signed out" and that unsent records are kept (ADR-078); unit tested, not run on a handset — *Manish*
- [x] Phone: More shows a card when the web names a newer pilot version, with a button to the download page (ADR-079); unit tested, not run on a handset; needs a web deploy to answer — *Manish*
- [x] Phone: Settings has an opt-in "Upload photos on Wi-Fi only" switch (off by default); photo files wait for Wi-Fi, reports still send (ADR-080); unit tested, not run on a handset — *Manish*
- [x] Phone: an owner sees a read-only "Today across sites" on Home (report state and attendance items per active site, online only, from the published overview views); accountants keep the web link (ADR-081); unit tested, not run on a handset — *Manish*
- [x] Phone: "Share today's summary" on Today sends every site's day as one text through the share sheet; the day slip now adds material used and received (stock left is the phone's estimate), cash out, advances and in, and the photo count. Read from the phone, so it works offline; no server, no new table; unit and screen tested, not run on a handset — *Manish*
- [x] Phone: a "Cash" card on Today logs cash spent in two taps (amount, Save; three to change the type) and an advance in three taps (Advance, amount, Save), down from six. It opens on the site and type or worker used last, with Change buttons. Saved to the phone first, so it works offline; same save functions as the Cash book and Advances screens, no new table; screen tested, not run on a handset — *Manish*
- [x] Phone: the Today Cash card offers "Same as last: ₹450" under the amount: one tap fills the amount last used for the type shown (Spent) or the worker shown (Advance), so a repeat needs no typing. Save is still the user's tap, and a cancelled entry is never offered. Read from the entries the card already loads, no new table or function; screen tested, not run on a handset — *Manish*
- [x] Phone: Save (and the form error) is pinned at the bottom of the Cash, Advances, Materials and Daily report forms, above the keyboard, so it is always in thumb reach. No tap count changes. Today's quick cards and the per-row Saves in the register are not pinned; screen tested, not run on a handset — *Manish*
- [x] Phone: each site card on Today has a "Mark everyone present (N)" button, so the day's attendance is one tap from Today (was two, through the Register). It uses the Register's own function: workers already marked are left alone, and an approved day shows the Register's refusal. No bulk undo: fix a wrong tap per worker in the Register. Screen tested, not run on a handset — *Manish*
- [x] Web: after an owner sends an invite or resends one on `/team`, a "Send on WhatsApp" button opens WhatsApp with the message ready (a Hindi line, who invited whom as what, the link, the address to sign in with, "works once, 72 hours"); the owner picks the chat and sends. It sits beside Copy link and shows whether or not the email went out. Same one-time, email-bound link as before (ADR-019, ADR-065); no database change. The message text is unit tested; not tried in a browser — *Manish*
- [x] Phone: the Today material card opens on the site you logged at last, with a Change site button for a user with more than one site (it used to log to the first site only). After you pick Used or Received it offers "Same as last: 10 bag", one tap to fill the quantity from your last entry of that material and kind; Save is still yours to tap, so a quantity is never filled in unasked. Read from the phone's outbox, no new table; one read function added in Materials (`lastMovementSiteId`), for Nikhil to review. Screen tested, not run on a handset — *Manish*
- [x] Web: the Workers page has a "Paste workers" box: one worker per line, `name, phone` (optional `, trade, pay`), tick consent, Add. New workers only, next code `W001…`; a blank trade becomes Labour and a blank pay type daily (ADR-082). Uses the existing `import_workers`, no database change. Tested as code, not tried in a browser — *Manish*
- [ ] Handset check of all of the above: `docs/audit/phone-test-checklist.md` S14 — *Manish*

---

## SiteSetu parity: add-ons (ADR-092)

*Decided; only ticked rows are built. An add-on is off until the owner switches it on. Tick a row only when its issue is merged and tested.*

- [x] Module switches: the owner turns each add-on on or off in Settings, and the server refuses writes when off (#467). Proven in `module_switches_test.sql`: off refuses, a retry still succeeds, on again loses nothing. The phone hides an off module and sends refused requests again once it is on. Not tried in a browser or on a phone — *Manish*
- [x] Web sidebar with a Company menu and a Site menu, a site switcher, and a menu sheet on a phone (#466). Unit tests cover both menus for each role. Not checked in a browser; the Hindi needs a native reader — *Manish*
- [x] Web lists (#468): one layout for advances, payment requests and wage periods, with filters and sort kept in the URL, pages, "Entered by", Excel and print. Not checked in a browser or on paper — *Manish*
- [x] Web site cash statement (#471): credit, debit and balance per site, totals by type, advances, photos, Excel and print. Not checked in a browser or on paper — *Manish*
- [x] Company and site dashboards (#469): an alert banner, count tiles, cash per site and spend by head for the owner; each site opens on today's numbers, with its details on a second tab. Unit and SQL tests in CI. Not checked in a browser or on a phone — *Manish*
- [x] Web person pages (#470): one page each for a worker, a labour contractor and a party, with totals and tabs. A worker's balance counts advances only. Unit tests here, ledger rights in the SQL tests. Not checked in a browser or on paper — *Manish*
- [x] Web search across workers, labour contractors and parties (#472): Company menu and a header button, tabs by type, sites per result, View and Payment. Unit tests here; row access is the tables' own RLS. Father's name is not stored. Not checked in a browser — *Manish*
- [x] Mark attendance upgrade (#473; migration `20261231090000_workforce_worker_father_name.sql`; phone database step 29): web `/attendance/mark` with date stepper, mark all present, filters, search and overtime hours; the phone register has the same filters and search. Father's name is a new optional field. Only a site's supervisor can mark. Not checked in a browser or on a phone — *Manish*
- [x] Phone structure pass (#474): a site opens into tabs Home, Workers, Parties, More and DPR; More is a grouped grid; summary cards and a floating Add button on site lists. Materials has no floating Add. Not checked on a phone — *Manish*
- [x] Other expenses, in the site cash book (#475; migration `20270101090000_cash_book_other_expenses.sql`; phone database step 30): the phone picks a head, takes an amount or quantity × rate and a bill photo; the web adds Office or Site expenses; the owner adds heads in Settings. SQL and unit tests in CI. Not checked in a browser or on a phone — *Nikhil's module, built by Manish*
- [x] Material requests: decisions on the phone and a link to the receipt (#476; migration `20270102090000_materials_request_status_receipts.sql`; phone database step 31): needed-by day and one photo; approve, sent or decline; a web page with Requested, Pending and Done counts; Receive on the phone fills the receipt form and links it. SQL and unit tests in CI. Not checked in a browser or on a phone — *Nikhil's module, built by Manish*
- [x] Materials extras: minimum stock, sub-items, vouchers; core, no switch (#477; migrations `20270103090000_materials_sub_items.sql`, `20270103100000_materials_vouchers.sql`): low rows are red and the dashboard banner names them; sub-items with their own stock; vouchers to another site or back to a party, cancelled by a reversal. Web only. SQL and unit tests in CI. Not checked in a browser — *Nikhil's module, built by Manish*
- [x] Subcontractors and work orders, an add-on (#478; migration `20270105090000_subcontractors.sql`; phone database step 33): work orders per site, work done with photos offline, payments into the cash book, and billed, paid, balance on the web. `subcontractors_test.sql` covers the balance, work above the order, cancellations, the switch and hidden amounts. Not checked in a browser or on a phone — *Manish*
- [x] Store: tools and machinery, an add-on (#479; migration `20270104090000_store.sql`; phone database step 32): items with a minimum per site, issue and return offline with date and condition, what is out and overdue on web and phone. `store_test.sql` covers stock, roles and the switch. Not checked in a browser or on a phone — *Manish*
- [x] Vehicles and fuel, an add-on (#480; migration `20270106090000_vehicles_fuel.sql`; phone database step 34): own and rented vehicles, days or hours worked and fuel offline, rented cost and fuel bills into the party ledger, litres in, out and stock, and mileage on the web. `vehicles_fuel_test.sql` covers attendance, rented cost, stock, mileage, the switch and hidden amounts. The migration was corrected after merge: as first merged it did not run, so no database had applied it. Not checked in a browser or on a phone — *Manish*
- [x] Team tasks (#481) — *Manish*
- [x] Company invoice with GST (#482) — *Manish*
- [x] Employee documents, an add-on (#483, ADR-095; migration `20270109090000_employee_documents.sql`): Aadhaar, PAN and bank proof photos on the worker page, owner only, every view recorded, deleted with the worker. `employee_documents_test.sql` covers roles, links, deletion and erase. Web only; not checked in a browser or on the hosted Storage — *Manish*

Parked: Transportation, Payroll (PF, ESIC, TDS), Performance, Member login, Office assets.

---

## Explicitly NOT in the MVP

Do not build these. See `docs/PRD.md` §6.7 for the full list and reasoning.

Approvals engine · Procurement and purchase orders · Projects and BOQ ·
Property sales and bookings · Financial reporting and P&L · Punch list ·
Notifications beyond the two push events above · Statutory registers · Worker self-service login · UPI payments ·
WhatsApp/SMS · Accounting integrations

Vehicles, fuel, store, GST invoices, performance and increments, team tasks,
transport, and worker Aadhaar/PAN storage are parked (proposed, ADR-085).

**If an issue asks for one of these, close it and link to this section.**
