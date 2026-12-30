# Decision log

Every non-obvious choice gets a row here, in the PR that makes it. Future-you and
new teammates read this to understand *why*, not *what*.

**Format:** one block per decision. Never delete a decision — supersede it.

---

## ADR-001 · Monorepo with Turborepo
**Date:** 2026-10-02 · **Status:** Accepted · **By:** team

**Context.** Web, mobile and database change together. Separate repos mean a
feature spans three PRs that can merge out of order.

**Decision.** One repository, pnpm workspaces, Turborepo for task running and caching.

**Consequences.** One PR per feature. Turbo caching keeps CI fast. Cost: everyone
clones everything, and Expo needs Metro configured for a monorepo.

---

## ADR-002 · Supabase, with RLS as the authorization boundary
**Date:** 2026-10-02 · **Status:** Accepted · **By:** team

**Context.** A four-person team for eight weeks cannot build and secure a custom
API server as well as the product.

**Decision.** Supabase for Postgres, Auth, Storage and PostgREST. Authorization
lives in Row Level Security on every table and view. The service-role key is used
nowhere in application code.

**Consequences.** Every client gets the same answer because the rule is in the
database. Privileged writes need narrow `SECURITY DEFINER` functions that check
the caller themselves.

---

## ADR-003 · Four roles, not seven
**Date:** 2026-10-02 · **Status:** Accepted · **By:** team

**Context.** The previous build defined seven roles plus an `is_founder` check
that was not in the role list, and documents disagreed on who approved spending.

**Decision.** Four roles only: `owner`, `project_manager`, `supervisor`,
`accountant`. A fifth requires a new ADR.

**Consequences.** Simpler policies, fewer test combinations. `admin`, `director`
and `site_engineer` are deferred.

---

## ADR-004 · Email sign-in first, phone OTP later
**Date:** 2026-10-02 · **Status:** Accepted · **By:** team

**Context.** Phone OTP in India needs a contracted SMS provider and DLT template
registration under TRAI rules — a third-party dependency with weeks of lead time.

**Decision.** MVP ships email + password with a verification link, and invites by
copyable link. Phone OTP is a post-MVP item.

**Consequences.** Onboarding never blocks on SMS delivery. Supervisors type an
email, which is slightly worse UX; we accept that for the pilot.

---

## ADR-005 · Rebuild rather than port
**Date:** 2026-10-02 · **Status:** Accepted · **By:** team

**Context.** A working previous version exists, built mostly by one person, with
known structural problems listed in `docs/IMPROVEMENTS.md`.

**Decision.** Build fresh. Use the old repo as a reference for *what* the product
does, never for *how*. Do not copy code.

**Consequences.** Slower start, better boundaries, and four people who understand
the system instead of one.

---

## ADR-006 · Identity schema: enum role, org bootstrap function, owner-only writes
**Date:** 2026-10-09 · **Status:** Proposed · **By:** Ishant

**Context.** Week 1 needs `organizations`, `profiles` and `memberships` plus the
`is_org_member` / `is_org_owner` predicates, and the docs fix no columns.

**Decision.** `memberships.role` is a Postgres enum `app_role` of the four roles, so
a fifth role needs a migration and an ADR (ADR-003). Organizations are created only
through `create_organization()`, a `SECURITY DEFINER` function that makes the caller
the first owner; there is no insert policy. Only owners write `memberships`. Column
grants limit updates (`role`; `name`, `timezone`; `full_name`), so ids, `org_id`,
`user_id` and `currency` are immutable. No table grants delete to anyone. `profiles`
are readable only by their own user in week 1. Predicates are revoked from `anon`,
so an anonymous call raises a permission error instead of returning false.

**Consequences.** Simple, testable policies and no way to self-promote. Costs: teammate
names are not visible until a published view or function exposes them; an owner can
demote the last owner (a last-owner guard is not in week 1, added by ADR-059 G1); membership removal in week 6
will need a narrow function because there is no delete grant.

---

## ADR-007 · Sites schema, and Identity's predicates reading Sites
**Date:** 2026-10-09 · **Status:** Proposed · **By:** Manish (review: Ishant)

**Context.** Sites is the first table most modules point at, so its shape spreads.
Two things also cut across modules. Identity's `memberships` names its org column
`org_id` while our docs said `organization_id`. And `has_site_access(site_id)`, an
Identity predicate, must read `site_assignments` to know which sites a supervisor
holds — an arrow from Identity up to Sites.

**Decision.**
- Organisation foreign keys are named `org_id` everywhere, matching `memberships`.
- `has_site_access` may read `site_assignments`. This is the one permitted upward
  read. Migration order is: Identity tables → Sites tables → Identity predicates →
  Sites policies.
- Geofence radius is whole metres, 50–2000, default 200. Coordinates are
  `numeric(9,6)`, range-checked in the database.
- Status is `text` + `CHECK`, not an enum: planned, active, paused, completed,
  archived. Moves among the first four are free; `archived` is terminal and is
  reached only through `archive_site()`, which is idempotent and closes open
  assignments.
- Address is one text field. Site names are unique per organisation, ignoring case,
  archived sites included.
- Sites and assignments are never deleted. Unassigning closes the row
  (`unassigned_at`); the assignee must be a member of the site's organisation,
  enforced by foreign key. Any member may be assigned in the MVP.

**Consequences.** History of who held a site, and when, survives every change.
Organisation membership is checked by the database, not by code. Cost: Sites cannot
apply its policies until Identity ships its predicates, so the two modules' migrations
interleave; an archived site cannot be restored without a new decision; and limiting
assignment to supervisors needs a new Identity predicate later.

---

## ADR-008 · audit_log shape, and write_audit() as the only writer
**Date:** 2026-10-09 · **Status:** Proposed · **By:** Anuradha

**Context.** Every module must attach one generic audit trigger to the tables it
owns (issue #4). The trigger has to work on tables with and without `org_id`
(`profiles` has none; `organizations` *is* the org), with or without a signed-in
actor, and must never let a client rewrite history.

**Decision.**
- `audit_log` columns: `id` (bigint identity), `table_name`, `row_id uuid`,
  `operation` (`INSERT` / `UPDATE` / `DELETE`), `actor_id` (`auth.uid()`, nullable,
  no foreign key), `org_id` (nullable), `old_data` / `new_data` (jsonb), `occurred_at`
  (transaction time). A check ties which of old/new is present to the operation.
- `org_id` is the row's `org_id`; for `organizations` it is the row's own `id`; for
  tables with neither, null. It is stored now so a later read policy needs no backfill.
- `write_audit()` is `SECURITY DEFINER`, `search_path = public`, and executable by no
  client role. It refuses to run unless attached `AFTER … FOR EACH ROW`, and refuses
  a table with no `id`, so it can never write a row for a change that did not happen.
- `audit_log` has RLS on, no policies and no grants: closed to every client. A
  `block_audit_log_mutation` trigger rejects `UPDATE`, `DELETE` and `TRUNCATE` even
  for the table owner.

**Consequences.** One row per changed row, provably, and no client can read, forge or
erase one. Costs: every audited table must have a uuid `id`; nobody can read the log
until a read policy or published function is decided; an `UPDATE` that sets a value to
itself is still recorded; and the retention purge (week 2) — and customer offboarding —
will need their own decision on how they get past the guard.

---

## ADR-009 · sync_push verdicts, and what the phone shows for each
**Date:** 2026-10-12 · **Status:** Proposed · **By:** Nikhil

**Context.** `sync_push` answers every record a phone sends, and the app shows that
answer to a supervisor, so the words are a contract every field module codes
against (build plan, week 2). The docs disagreed on one of them: the build plan says
`retry`, `docs/ARCHITECTURE.md` and the technical design say `retryable_error`. Nothing
said which phone status each answer becomes, or what a replayed record gets back.

**Decision.**
- `sync_push` returns exactly one verdict **per record**, never one per batch. The four
  words are `accepted` · `conflict` · `rejected` · `retryable_error`, matching
  `docs/ARCHITECTURE.md`. `retry` is not used anywhere.
  - `accepted` — the server holds this record. This includes a record it already had:
    a replay of the same `(entity, record_id)` with the same content is `accepted`
    again and creates nothing.
  - `conflict` — the server holds something the phone may not overwrite: the same
    `(entity, record_id)` with different content, or a record that targets one a
    manager has already approved. The server keeps its version.
  - `rejected` — this record will never succeed as sent: invalid input, an unknown
    entity, or a permission check that says no. It carries a reason code and is not
    retried.
  - `retryable_error` — nothing was written and sending again may work: rate limit,
    lock timeout, or an unexpected server error. If the whole batch is refused (for
    example by the rate limit), every record in it gets `retryable_error`.
- `record_id` is a uuid made on the phone and becomes the row's `id` on the server
  (ADR-008 already requires a uuid `id` on every audited table). That id is what
  makes a replay harmless.
- The phone shows six statuses, mapped from the outbox and the verdict:

  | Phone status | When |
  | :-- | :-- |
  | `pending` | saved on the phone, not sent yet |
  | `syncing` | in a batch that has not been answered |
  | `synced` | verdict `accepted` |
  | `failed` | verdict `retryable_error`; stays in the outbox and is sent again |
  | `conflict` | verdict `conflict`; kept on the phone and shown for review |
  | `rejected` | verdict `rejected`; shown with its reason |

  The app says "submitted" only for `synced`.
- Identity comes from `auth.uid()`. A device id in the request is for logging only and
  is never trusted as identity.
- `sync_push` stays a thin router: it checks the envelope, then hands each record to
  its owning module. How each module receives a record is a separate decision, to be
  agreed with Attendance and Daily Reporting before week 5.

**Consequences.** Every field module knows the four outcomes it must produce, and the
app has one place that turns them into words. A replay is always safe. Costs: each
owning module must tell "same content" from "different content" for its own records to
choose between `accepted` and `conflict`; the list of reason codes for `rejected` still
has to be written down in the week 2 spec; and nothing here settles the module handler
contract.

---

## ADR-010 · Mobile shell: device database behind an interface, tested on sql.js
**Date:** 2026-10-12 · **Status:** Proposed · **By:** Nikhil

**Context.** Every field module will keep records on the phone, and IMPROVEMENTS #6
says the mobile app must be tested from week 1. Jest cannot load `expo-sqlite`, because
it is native code. Mocking it would test our SQL against nothing. A native SQLite library
for Node needs a C++ build, which is fragile on Windows, and CI runs on Node 20.

**Decision.**
- All on-device SQL goes through `DeviceDb` (`apps/mobile/src/db/device-db.ts`):
  `exec`, `run`, `all` and `transaction`. The app implements it with `expo-sqlite`;
  Jest implements it with in-memory **sql.js** (SQLite compiled to WebAssembly), so
  tests execute the real SQL.
- The device schema changes only through numbered migrations (1, 2, 3 …, no gaps),
  tracked in `PRAGMA user_version`. Each one runs in a transaction with its version
  bump. Shipped migrations are never edited.
- Each connection turns on `foreign_keys` and WAL before migrating.
- Navigation uses `expo-router`, with routes in `apps/mobile/src/app/`.
- Until `packages/config` lands (Ishant is creating it, see #14), mobile uses Expo's
  own eslint and tsconfig, plus `no-explicit-any` as an error.

**Consequences.** Other modules write their mobile SQL against one interface and get
real SQL tests for free. Costs: sql.js is not byte-for-byte the SQLite build on the
phone, so anything version-specific still needs a check on a device; `transaction`
uses our own BEGIN/COMMIT, which, like `withTransactionAsync`, can pull in a query
started outside it; and the shell has no app-wide database handle yet, which the
outbox work adds.

---

## ADR-011 · Workforce schema: split wage rates, append-only, anonymize instead of delete
**Date:** 2026-10-16 · **Status:** Accepted · **By:** Ishant (review: Manish, on #23)

*First merged as a second ADR-010; renumbered. Migration comments that say
"ADR-010" for Workforce mean this one.*

**Context.** Attendance points at workers, and Wage Summaries reads rates, so the shape
spreads (issue #23). Rates are also the one thing a supervisor must never read, while
the same supervisor needs the roster to mark attendance.

**Decision.**
- W1. Pay type is `daily` or `hourly`, as `text` + `CHECK`. Overtime pay belongs to
  Wage Summaries.
- W2. Rates live in `worker_wage_rates`, apart from `workers`, so RLS can close them
  with `can_view_wages(org_id)` (owner and accountant) while `workers` stays readable
  by the roster rule. A rate is `numeric(12,2)` rupees, greater than zero.
- W3. Rates are effective-dated and append-only: a new rate is a new row, there is no
  UPDATE or DELETE grant, and two rates cannot start on the same day. Owner and
  accountant may add one (`can_view_wages`). `worker_effective_rates` (security
  invoker) and `worker_rate_on(worker, date)` are how others read them.
- W4. The worker code is chosen by the contractor and unique per organisation,
  ignoring case. It and `org_id` cannot be changed after creation.
- W5. Personal data is a name and an optional phone. One worker row per organisation.
- W6. Nothing is deleted. `status` retires a worker; `anonymize_worker()` clears the
  name and phone, closes open assignments, and is terminal. Assignments close
  (`unassigned_at`), as in Sites, and a closed one is never reopened.
- W7 (extended by W9, W10). The roster rule is `has_worker_access(worker)`: owner and project_manager
  across the org, anyone with `has_site_access` to a site the worker is assigned to.
  It is private to Workforce; other modules read a view.
- W8. `import_workers(org, rows)` is `SECURITY INVOKER`, keyed on code, at most 1000
  rows, one result per row. It takes the organisation as an argument because a user
  may belong to several.
- W9. Attendance reads the roster only through `worker_roster` (security
  invoker): one row per assignment, open and closed, with worker code, name,
  trade and status, and no rates. So a closed row keeps its name,
  `has_worker_access` also counts a closed assignment at a site the caller can
  access: a supervisor sees everyone ever rostered at their site, no one else.
- W10. An accountant reads the full `workers` row of every worker in their
  organisation, including phone (personal data, DPDP), pay type, `created_by` and
  `anonymized_at`, through `can_view_wages` inside `has_worker_access`. They already
  read every rate, and need the name and code to pay a person and the phone to reach
  them about pay. They cannot create, edit, assign or import. This widens `workers`
  only: assignments and `worker_roster` still follow `has_site_access`. Worker
  visibility now follows `can_view_wages`, so changing that predicate changes who
  reads workers (2026-10-18).
- W11. A worker's pay type cannot change once they have a wage rate. A rate row has
  no basis column, so switching daily and hourly would reread every past rate. A
  trigger enforces it for every writer; to change the basis, add a new worker code.
  (W10 is the accountant's read access, #59.)
- W12. A re-import with a blank or missing phone keeps the stored phone. Clearing a
  phone is done on the worker's page.
**Consequences.** A supervisor can run attendance without ever seeing pay. Rate
history is complete, so a wage summary can be reproduced for any past date. Costs:
ADR-071 removes direct identifiers from audit snapshots. The
`workers_select` policy tests `can_manage_sites` first because a row being inserted
is not yet visible to `has_worker_access`; and `import_workers` is not the published
function the architecture lists as `import_workers(rows)`, so ARCHITECTURE.md gains
the extra argument.

---

## ADR-013 · Daily reports: draft, submit, edit with history, review is final
**Date:** 2026-10-17 · **Status:** Proposed · **By:** Anuradha (review: Nikhil)

**Context.** Issue #29. Daily Reporting is the second field-capture module, and
Offline Sync (#13) will push its records, so the shape has to survive replays and a
stale phone. The issue left three questions open: what makes a blocker serious, the
size limits, and whether a manager can edit.

**Decision.**
- R1. A report has a status: `draft`, `submitted` or `reviewed`, as `text` + `CHECK`.
  A draft may be incomplete and is visible only to its author. Completeness
  (headcount and non-blank work done) is checked when it becomes `submitted`.
- R2. One report per site per date, whoever files it. The date may not be later than
  UTC today + 2, which allows the local tomorrow in every time zone. The guard reads
  no Identity table, so it needs no new published function.
- R3. A serious blocker is a boolean `serious_blocker` the supervisor sets, and it
  needs blocker text. `daily_report_status.flagged` is `serious_blocker or
  safety_incident`; both are also shown on their own. A flag is a column and a view,
  nothing more: no push, email or SMS.
- R4. Limits: work done 4000, blockers 2000, next-day plan 2000, edit reason 500,
  review note 1000, photo caption 200, headcount 0-1000, photos 10 per report, 10 MB
  each, jpeg, png or webp.
- R5. Only the author edits, and only until the report is reviewed. A manager marks a
  report reviewed through `review_daily_report(report_id, note)` and never edits.
- R6. An edit to a submitted report is an ordinary `UPDATE` that must carry
  `edit_reason`. A `BEFORE UPDATE` trigger copies the previous values into
  `daily_report_revisions` with the editor, the time and the reason, then clears the
  reason. Because it is a trigger it binds every writer: web, phone and the future
  sync handler. A report cannot go back to draft, and a reviewed report refuses every
  update, so a stale phone cannot overwrite it.
- R7. Revisions are append-only, even for the table owner: no client grant, and a
  trigger rejects UPDATE, DELETE and TRUNCATE.
- R8. A photo is metadata in `report_photos`; the file is in the private
  `report-photos` bucket at `<org>/<site>/<report>/<photo>.<ext>`, a path the row
  fixes. A photo may be added after submit and after review (a slow upload must not be
  lost) but is never changed or removed. A file can be uploaded only at the exact path
  of a metadata row made by the uploader, and read only by someone who can read that
  row, so a draft's file stays with its author.
- R9. `review_daily_report` answers a missing id, a draft and another organisation's
  report with the same `42501`, and reviewing a reviewed report is a no-op.
- R10. For `sync_daily_reports` and `sync_report_photos`, "same content" is
  `site_id, report_date, status, headcount, work_done, blockers, serious_blocker,
  safety_incident, next_day_plan` and `report_id, storage_path, caption, size_bytes,
  content_type`. The handlers wait for Offline Sync's `sync_result` type.

**Consequences.** A submitted report has complete history, and every rule that matters
is in the database, so no client can skip it. A manager who disagrees with a report can
only say so in the review note. Costs: `audit_log` records each row's content, so once
an owner may read it (PR #32) the owner can read a supervisor's draft text there,
which R1 hides from the reports table; a second supervisor who files the same site and
date is refused by the unique key (sync will show a conflict); the photo-limit trigger
runs before RLS and so steps aside for callers the policy will refuse; and the bucket
policies on `storage.objects` are tested here only against a shim, so they need one
check on a real Supabase project.
## ADR-012 · Audit guards: owner-only read, per-user rate limit, 3-year retention floor
**Date:** 2026-10-16 · **Status:** Proposed · **By:** Anuradha (input: Ishant, Nikhil; issue #19)

**Context.** `audit_log` was closed to everyone and had no way to shed old rows, and
`sync_push` needs a flood guard (ADR-009). The PDFs say the rate limit is per
organisation; issue #19 says per user. The roadmap (CUJ-6) keeps attendance and wage
records at least three years.

**Decision.**
- **Reading.** `audit_log_select` policy: `org_id is not null and is_org_owner(org_id)`,
  plus `grant select` to `authenticated`. Project managers, supervisors and accountants
  see zero rows; rows with a null `org_id` (`profiles`) stay closed. A policy, not a
  function. No client gains any write.
- **Rate limit.** `enforce_rate_limit(p_key text, p_limit int, p_window interval)
  returns void`, `SECURITY DEFINER`, executable by `authenticated`. Counted **per user**
  (`auth.uid()`) and key, in a fixed window; this supersedes "per organisation" in the
  workflows and design PDFs. Past the limit it raises SQLSTATE **`PT429`** with a retry
  HINT; nothing else raises it. Keys are an allowlist with a ceiling and a minimum
  window each (`sync_push` 120 per 1 minute, `create_invite` 30 per 1 hour,
  `accept_invite` 10 per 1 hour): a caller may be stricter, never looser, so calling the
  function directly cannot loosen or reset one's own limit. `rate_limit_counters` has
  RLS, no policies, no grants. The increment rolls back with the caller's transaction.
- **Retention floor.** Three years, in `audit_retention_floor()`. `purge_audit_log(
  p_before, p_reason)` is the only way to delete from `audit_log`. It is executable by no
  client role (an operator runs it), needs a reason of 10+ characters, and refuses a
  cutoff inside the floor. The append-only guard allows DELETE only while the purge's
  transaction-local switch is on **and** the row is older than the floor; UPDATE and
  TRUNCATE stay blocked for everyone. `purge_log` also has a table CHECK that a row
  cannot record a purge inside the floor. So the floor is enforced in three places.
- **`purge_log`.** Append-only, no client grant, one row per purge (including one that
  matches nothing), none for a refused purge. It records counts, not purged rows.
  It carries no audit trigger: it is itself a log.
- **Removing a user or worker** keeps `audit_log.actor_id` and the event. ADR-071
  supersedes the original snapshot exception and removes identifying fields from the log.

**Consequences.** Owners can finally see their organisation's history, a stuck phone
cannot starve its colleagues, and no row younger than three years can be purged by any
route short of dropping the guard. Costs: raising a rate ceiling or the floor needs a
migration; a superuser can still drop the triggers, as before; there is no scheduler,
so purges are run by hand; `rate_limit_counters` rows are never cleaned up (one row per
user and key, so small); and the design PDF's name `purge_expired_non_statutory`
differs from `purge_audit_log`.

---

## ADR-015 · Materials: fixed units, a unit that never changes, warn on negative stock
**Date:** 2026-10-18 · **Status:** Proposed · **By:** Nikhil (issue #30)

**Context.** Materials is defined per site and fed by a ledger that phones write
offline (part 2, week 4). The issue left open the quantity type, the units, what a
negative balance does, and where the low-stock threshold lives.

**Decision.**
- Quantities and the threshold are `numeric(12,3)`.
- `unit` is text + CHECK over a fixed list: `nos, bag, kg, tonne, litre, cft, cum,
  sqft, sqm, rft, m, brass, trip`. A unit is **fixed once the material exists**:
  there is no update grant on it, because changing bags to kg would silently change
  what every earlier ledger row means. A wrong unit means a new material.
- A negative balance is **warned, never blocked**. Two phones offline can both record
  usage, and only the server sees the total, so blocking would bounce real field
  records. Part 2 flags it in `material_alerts`.
- The threshold lives on the material; null means no alert.
- Managers (`can_manage_sites`) define and edit materials on the dashboard; only the
  name and threshold change, and nothing is deleted. Reading follows
  `has_site_access`. Recording (part 2) follows `can_record_on_site`.
- On an archived site, definitions stay editable by managers. The ledger is closed
  there by `can_record_on_site`, and freezing definitions too would mean reading
  Sites' `status` column, which the boundary rules allow only through a published
  Sites function or view.

**Consequences.** Units stay comparable across sites and exports, and offline usage
is never lost. Costs: a new unit needs a migration; a supervisor cannot add a material
that is not defined yet (watch it in the pilot); and a manager can still rename a
material on an archived site.
## ADR-014 · sync_push envelope, handler contract and failure rules
**Date:** 2026-10-17 · **Status:** Proposed · **By:** Nikhil (handler shape agreed with Manish and Anuradha on #13)

**Context.** ADR-009 fixed the four verdicts. Field modules also need to know what
the phone sends, how a record reaches their table, and what happens when something
fails, before they build their tables in weeks 3–4. The rate limit (#19) rolls its
count back with the caller's transaction, which matters for how errors are returned.

**Decision.**
- `sync_push(p_batch jsonb) returns jsonb` is `SECURITY INVOKER`, executable by
  `authenticated` only, and refuses a call with no `auth.uid()`. Envelope:
  `{ version: 1, device_id, records: [{ entity, record_id, payload }] }`, with 0–100
  records and `(entity, record_id)` unique within a batch. The response is
  `{ results: [...] }`, one result per record, in request order.
- A bad envelope is answered as `{ error: "invalid_envelope", reason }`, not raised,
  so the rate-limit increment is kept and malformed calls still count.
- `enforce_rate_limit('sync_push', 120, '1 minute')` runs once per call, before
  anything else. Only `PT429` is caught, and it makes every record
  `retryable_error` / `rate_limited`. Any other error, including the function being
  missing, fails the whole call. The router never skips the limit.
- Each record goes to `sync_<entity>(p_record_id uuid, p_payload jsonb) returns
  sync_result`, for one of seven fixed entities, in its own sub-transaction. A
  record whose handler does not return `accepted` leaves no rows. Handler
  exceptions map to fixed reason codes (#33). Database error text never reaches
  the client.
- The handler, not the router, decides replay against conflict, because only the
  owning module knows which columns are "the same content".
- A handler must cast what it returns, e.g. `return ('accepted', null)::public.sync_result;`.
  A bare `('accepted', null)` fails at run time ("returned type unknown does not
  match expected type sync_verdict"), and the router reports it as `server_error`.

**Consequences.** Every field module codes against one fixed shape, and a replay,
a poison record or a rate-limited phone each has one defined outcome. Costs: the
no-duplicate guarantee depends on each of seven handlers being idempotent, which a
shared handler contract test must check when they are wired (week 5); a sub-transaction
per record costs a little per record, capped by the 100-record limit; and
`sync_push` depends on `enforce_rate_limit` (#32): if that function is ever removed
or renamed, every push fails instead of running unlimited.

**Amended (#28, 2026-10-20).** A handler's exception map has one more row: SQLSTATE
`PS409`, raised by a lock trigger when a phone writes to a record a manager has
already approved (Attendance's approved-day lock, agreed on #13), is answered
`conflict` / `locked`. The server keeps its version, and the phone shows the record
for review (ADR-009). Without the row it fell through to `retryable_error` /
`server_error`, and a stale phone would have retried the same record for ever. The
clause matches exactly `PS409`, not the `PS` class: nothing else may use it, and the
router's own `PS001` stays separate. It is a new migration
(`20261027100000_sync_push_locked_conflict.sql`), since the first one had merged.

**Amended (#107, 2026-10-20).** The shared handler contract test this ADR called for now
exists: `supabase/tests/sync_contract_test.sql`. Through `sync_push`, for each of the seven
handlers, it checks that the handler has the fixed shape; that a record pushed twice is
accepted twice and stored once, and a whole batch pushed twice writes nothing the second
time; that a bad record between two good ones is rejected with a reason, leaves no row, and
does not stop the good ones being stored; and that every verdict is a fixed code with no
database detail. It adds no table, column or function. Handler-specific rules stay in each
module's own suite. A handler that fails a check there is a bug in its module, not a reason
to loosen the suite.

---

## ADR-016 · The device outbox: one row per record, dirty edits, backoff, recovery
**Date:** 2026-10-18 · **Status:** Proposed · **By:** Nikhil (issue #39)

**Context.** Every field record must survive no signal and a killed app, reach the
server exactly once (ADR-009, #33), and never show as submitted early. The outbox is
the one place on the phone that decides what is sent and what each answer means.

**Decision.**
- Device migration 1 creates `outbox`: one row per `(entity, record_id)`, with
  `seq` as the send order, so a parent captured first is sent first. The table
  itself checks the entity list, the status list and that the payload is a JSON
  object.
- Saving a record again keeps its row and its place, and takes the new payload. If
  its batch is in flight, the row is marked `dirty`, and after any verdict it
  returns to `pending`, so an edit made during a push (a draft submitted while the
  draft was being sent) is never lost.
- A batch is at most 100 rows: `pending`, plus `failed` rows whose retry is due.
  `retryable_error` and a failed push back off 30 s, 60 s, 2 min, …, at most 30 min.
  `conflict` and `rejected` are never retried by themselves; saving the record
  again re-queues it.
- On app start, rows left `syncing` by a killed app return to `pending`. This is
  safe because the server never duplicates a replayed record.
- Only `accepted` makes a row `synced`, the one state the app may call
  "submitted". Ids come from `expo-crypto`'s `randomUUID` on the phone.

**Consequences.** The sender (week 5) only has to claim a batch, send it, and hand
back the answers or a failure. Costs: one in-flight batch at a time, by design; a
record waiting on a 30-minute backoff waits even if the network returns sooner
(the sender may later offer a manual retry); and `synced` rows stay in the table
until a cleanup rule is decided.

**Amended (#66, #67, 2026-10-19).** "One in-flight batch at a time" holds per
sync engine, not per phone: across a user switch, two engines can each have a
batch in flight. That is safe because no step settles another run's rows.
- `releaseBatch` and `returnBatch` act only on the keys of their own batch.
- After a push, only the keys the server left unanswered are released.
- A local failure after a claim fails the rows still owned, with a backoff.
- `recoverInterrupted` resets every `syncing` row, so it runs once per app
  session, when the database opens.

---

## ADR-017 · The stock ledger: one writer, replay before permission, warn-only alerts
**Date:** 2026-10-20 · **Status:** Proposed · **By:** Nikhil (issue #30)

**Context.** Materials part 2 adds the ledger phones write offline and the web writes
online. It must never duplicate a replayed push (#33), never be edited, give one
error for "missing" and "not yours", and compute the balance itself. The PRD says
low or negative stock is warned "where a reason is required"; FEATURES.md and #30 say
the reason is mandatory on an adjustment.

**Decision.**
- `material_transactions` is append-only, enforced by a trigger even for the table
  owner, with no client write grant. `apply_material_transaction()` (`SECURITY
  DEFINER`) is its only writer, and `sync_material_transactions()` is a thin
  `SECURITY INVOKER` handler that calls it, so web and phone follow one rule.
- Opening, receipt and usage are positive; an adjustment is signed and non-zero and
  needs a reason. One opening per material. A future `occurred_on` is refused (UTC
  today + 1, since India is ahead of UTC). Following FEATURES.md, the single source of
  scope, a reason is required on an **adjustment**, not on usage that goes negative:
  a phone offline cannot know the true balance, so that rule could not be enforced.
- **Replay before permission.** The caller's own record, sent again with the same
  content, returns at once, even if the caller has since lost the right to record
  (e.g. the site was archived). This is so a phone that missed the answer still
  hears "done". Anything else is checked first: a missing, foreign, other-site or
  archived material and a wrong role all raise one `42501`; the same id with
  different content raises `23505` (sync_push: `conflict`).
- Only the assigned supervisor records (`can_record_on_site`); owners and managers
  review, as the PRD's roles say.
- `material_balances` sums the ledger (usage negative) per material, 0 when empty.
  `material_alerts` flags `negative` below zero and `low` at or under the threshold;
  no threshold, no low alert. Both are `security_invoker`.

**Consequences.** The balance a manager sees can always be rebuilt from the ledger,
and a replay can never double stock. Costs: an office correction needs a supervisor
on that site; a material with a threshold and no movements shows as low until its
opening is recorded; and stock never leaves the ledger, so offboarding will need a
decision on how to get past the guard.

**Follow-up, 2026-12-01 (Nikhil).** Two checks added in a new migration, both `22023`
(sync_push: `rejected / invalid_input`), after the replay check so a stored row never
bounces on retry: `occurred_on` may not be older than 365 days (UTC today - 365), and an
`opening` is refused when the material already has any movement. The phone also refuses
an old day (`date_old`), never looser than the server. Cost: with two phones offline, a
receipt that reaches the server before the opening makes the opening fail; the
supervisor re-enters it as an adjustment with a reason.

---

## ADR-018 · The sync sender: transport seam, signed-in only, one run at a time
**Date:** 2026-10-18 · **Status:** Proposed · **By:** Nikhil (issue #47)

**Context.** The outbox (ADR-016) and `sync_push` (ADR-014) exist; nothing yet moves
records from one to the other. The PRD asks that records "sync on their own when the
network returns". No Supabase client exists on the phone, sign-in is Identity's (#14),
and there is no team dev Supabase project yet.

**Decision.**
- `runSync()` claims a batch, sends `{ version: 1, device_id, records }`, applies the
  verdicts and releases anything unanswered, up to 5 batches per run. A failed call or
  a refused envelope releases the batch and stops the run; the outbox backoff decides
  the next try.
- **Nothing is claimed when no one is signed in**, so records are not marked failed,
  and do not pile up backoff, for a reason that is not theirs.
- The server is reached only through a `SyncTransport` (`hasSession`, `push`). The real
  one calls `supabase.rpc('sync_push')` and turns an error into a reason code
  (`server:<SQLSTATE>` or `network`), so every sender path is tested without a network.
- Runs never overlap (`singleFlight`). They start once at launch, on returning to the
  foreground, when connectivity returns, every 60 s while open, and 2 s after
  `requestSync()`, which capture screens call after a save.
- The device id lives in device migration 2 (`device_settings`) and is for logging only.
- The app's one Supabase client uses the publishable key and stores the session
  encrypted (the Supabase Expo guide's `LargeSecureStore`), because site phones get
  lost and shared. Sign-in screens stay Identity's.

**Consequences.** Capture screens only save to the outbox and call `requestSync()`.
Costs: until sign-in exists the app syncs nothing (sign-in: #56, ADR-031); an end-to-end test needs a dev
Supabase project with the migrations applied; supabase-js adds about 0.8 MB to the
bundle; download of sites, materials and the roster to the phone is a separate,
still unplanned piece of Offline Sync; and the outbox does not record who captured a
row, so on a shared phone records saved under one user would be pushed under the
next user's session. That must be closed before sign-in ships (#14): tag each row
with its author and send only the signed-in user's rows, or block sign-out until
the outbox is empty.

**Amended (#66, #67, 2026-10-19).** "Runs never overlap" holds within one engine
(`singleFlight`). Two engines, for example the old and new user's across a
sign-in, can overlap. Each run releases only the rows it still owns (ADR-016
amendment), so overlapping runs cannot settle each other's batches.

---

## ADR-019 · Invites: link grants access, 72-hour expiry, owners may invite owners
**Date:** 2026-10-17 · **Status:** Accepted · **By:** Ishant (review: Nikhil; issue #25)

**Context.** ADR-004 fixed email + password sign-in with an invite by copyable link,
but left open who a link admits, how long it lives, which roles may be invited, and
whether the email is actually sent. Answered by Ishant on #25.

**Decision.**
- I1. The link alone grants access: any signed-in user who opens a valid link joins
  with the invited role. The invited email is the address the link is sent to, not a
  check on who accepts. *Replaced by ADR-065 I1: only the invited email can accept.*
- I2. An invite is valid for 72 hours, set by `create_invite()`, never by the client.
  First set to 10 minutes, then raised because the link goes by email and a supervisor
  on site may read it hours later; 72 hours covers a weekend. The owner can revoke early.
- I3. Only an owner invites, and any of the four roles may be invited, owner included.
- I4. Only a sha256 of the token is stored. The raw token (244 random bits) is
  returned once to the inviting owner.
- I5. `accept_invite()` returns the organisation id, or null for every refusal
  (unknown, expired, revoked, used). It does not raise, because `enforce_rate_limit`'s
  counter rolls back with the caller, and a raising refusal would make token guessing
  free. Accepting is limited to 10 tries an hour per user; creating to 30.
- I6. An existing member who accepts keeps their role, and the invite is used up. *Replaced by ADR-059 G5: the invited role now applies.*
- I7. The invite email is sent in the MVP, from the organisation's own mailbox over
  SMTP, by a server action in `apps/web` acting as the signed-in owner. Supabase's
  built-in invite is not used, because it needs the service-role key (rule 2). The
  same mailbox is set as Supabase Auth's custom SMTP, so verification and invite
  emails come from one address. The owner also sees the link once, to copy, in case
  the email does not arrive.

**Consequences.** Onboarding is one tap, with no email match to get wrong. Cost: a
forwarded or leaked link admits whoever opens it within 72 hours, with the invited
role, and for an owner invite that means full control. Revoking and the hash-only
token are the protections; the window is not short. Sending email adds SMTP
credentials, which live only in server env, never in git or the browser (I7).

---

## ADR-020 · Outbox rows belong to their author; only that user's session sends them
**Date:** 2026-10-18 · **Status:** Proposed · **By:** Nikhil (issue #54)

**Context.** ADR-018 left a gap: the outbox did not record who saved a row. Site
phones are shared, so after supervisor A signs out and B signs in, A's unsent
records would go out under B's session. The server would write them as B or reject
them under B's RLS. Either A's work is misattributed, or it is lost to a verdict
that is not A's fault. This had to close before mobile sign-in ships.

**Decision.**
- Device migration 3 adds `outbox.author_id`, the signed-in user's id at save time.
  `enqueue` requires it. A re-save makes the saver the author, because that person
  is responsible for the latest payload. The server still decides under their RLS.
- `claimBatch` takes an author and claims only their rows. The sender asks the
  transport for `currentUserId()` at the start of a run and claims for that user.
- `push(batch, userId)` binds the batch to its author. The transport reads the
  session **once**, refuses if it belongs to anyone else, and sends that same
  session's access token as the `Authorization` header (supabase-js keeps a header
  that is already set). A user switch cannot slip between the check and the call.
  A refused push hands the batch back to `pending` with no retry penalty, and the
  run stops (`session_changed`).
- Sign-out is **not** blocked. Other users' rows wait and go out when their author
  signs in again. `countUnsent(db, authorId)` lets the sign-out screen warn first.
- A row with no author (only possible from before migration 3, and none exist,
  since no capture screen had shipped) is never sent.

**Consequences.** Switching users on a shared phone loses nothing, and each user's
records go out under their own session. Costs: a user who never signs in again
leaves their rows on the phone, visible as unsent but not sent. After a switch, the
new user's records wait for the next trigger (at most 60 s). The transport depends
on supabase-js not overwriting an `Authorization` header we set, which a library
upgrade must not break; a test covers our side of it. The home screen still counts
every user's rows until the sync status screen shows per-user counts.

**Amended (#69 review, 2026-10-19).** The home screen no longer counts every
user's rows: the sync status is scoped to the signed-in user, and with no user
there is none (ADR-029).

---

## ADR-021 · Attendance capture: one visit row, geofence in the database, days keyed by site and date
**Date:** 2026-10-20 · **Status:** Proposed · **By:** Manish (issue #28; handler contract agreed on #13, review: Anuradha)

**Context.** Attendance is the first module a supervisor uses on the phone with no signal,
and the first whose wage-relevant rows are approved by someone else. The issue left open
how check-out is stored, how half a day and overtime are shaped, how many days a site has,
what a replayed record is compared on, and whose clock counts. Two things also cut across
modules: the geofence needs a site's coordinates, and two supervisors on one site can open
the same day on two phones.

**Decision.**
- **D1 · Check-out is the same row.** `site_visits` has one row per visit. Check-in creates it
  with a phone-made uuid; check-out sets the check-out columns of that row, once. The policy
  matches only a row with `check_out_at is null`, so a second check-out, or a colleague's,
  changes 0 rows. No "one open visit" rule (D12): a forgotten check-out must not become a
  permanent conflict on the next day's check-in.
- **D2 · Half a day is a status**: `present`, `absent`, `half_day`, `leave`. No fraction.
- **D3 · Overtime** is `numeric(4,2)` hours, 0 to 8 inclusive, and non-zero only on `present`
  or `half_day`. Raising the maximum is a migration.
- **D4 · One day per site per date**, not per supervisor. A unique index on
  `(site_id, attendance_date)`.
- **D5 · Entries point at their day by natural key** `(org_id, site_id, attendance_date)`, not by
  the day's id. Two phones that open the same day offline with different uuids do not strand
  each other's entries; the second day insert is a harmless duplicate that the sync handler
  answers `accepted`. Two phones marking the *same worker* is a real disagreement: one entry per
  worker per day, first writer wins, the second hears `conflict` (#34). Rejected: a day-id foreign
  key (the second phone's entries would retry forever on a parent that is not there) and a
  hash-derived day id (needs the same hash on the phone).
- **D6 · "Same content" for a replay** is the caller-writable columns of that push, excluding
  ids, timestamps and anything the server stamps. Check-in push: `site_id`, `check_in_at`,
  `check_in_lat`, `check_in_lng`, `check_in_reason`. Check-out push: `check_out_at`,
  `check_out_lat`, `check_out_lng`, `check_out_reason`. A handler compares only the fields its
  push carries, so replaying the check-in after the check-out is `accepted`. Day:
  `site_id`, `attendance_date`. Entry: `site_id`, `attendance_date`, `worker_id`, `status`,
  `overtime_hours`, `note`. The handlers themselves arrive in the next PR.
- **D7 · Two clocks.** `check_in_at` / `check_out_at` are the phone's clock, because an offline
  record is hours old by design; `created_at` / `updated_at` are the server's. The phone's clock
  is accepted up to one day ahead of the server and not beyond. Nothing is paid on a clock: a
  manager approves the day.
- **D8 · The geofence rule applies to check-out too.** The database computes the distance
  (pure-SQL haversine, Earth radius 6371008.8 m, no PostGIS) and flags the visit when distance
  is greater than `geofence_radius_m`; exactly on the radius is inside. Outside, a trimmed
  reason of 1–500 characters is mandatory. The distance and the flag have no column grant, so
  the phone cannot set them. The flag is a record of the day and is not recomputed if the radius
  changes later.
- **D9 · Sites publishes `site_geofence`** (`security_invoker`: `id`, `org_id`, `latitude`,
  `longitude`, `geofence_radius_m`). Attendance reads a site's pin only through it, as the
  architecture requires. A caller who cannot see a site gets no row, and the trigger answers
  `42501`, the same as for a site that does not exist.
- **D10 · Rostered on a date** is the Asia/Kolkata calendar day of `assigned_at` and
  `unassigned_at`, both ends inclusive, read from `worker_roster`. One helper function
  (`attendance_local_date`) holds the zone. `organizations.timezone` has no published view, so
  it is not read.
- **D11 · `attendance_days` has its final shape now**: `status` (`open`, `approved`, `rejected`)
  and the reviewer's stamp, with a table rule that an open day carries no stamp, a reviewed day
  says who and when, and a rejection says why. No client can write them yet, so every day is
  `open`; the review function and the lock come next.
- **D12 · No one-open-visit rule.** A visit is not refused because the same user has another
  open visit. A forgotten check-out must not turn the next day's check-in into a permanent sync
  conflict; managers see open visits instead.
- **D13 · FEATURES ticks.** A row is ticked only when a named test proves the database side of its
  wording. Parts that need a screen or the phone stay unticked, and the module note says so.
- **Validation failures are `23514`** (the sync router answers `rejected` / `invalid_input`): a
  missing reason, a bad range, a phone clock too far ahead, a date beyond UTC today + 1, and a
  worker who was not rostered. The roster rule is an AFTER INSERT trigger on entries, so the
  policy answers first (`42501`) and another organisation's worker is stopped by the foreign key
  (`23503`).
- `mark_all_present(site, date)` is `SECURITY INVOKER`: it opens the day if needed and adds a
  `present` entry for every active worker rostered that day who has none yet, so it never
  overwrites an exception and returns how many it created. Offline, the phone writes those
  records itself.
- The two pure helpers (`attendance_distance_m`, `attendance_local_date`) are executable by
  `authenticated`, because the triggers run as the caller and must call them. They read no table.

**Consequences.** Once the phone screens and the sync handlers ship (next PR and the mobile
work), a supervisor can check in, mark a site and fix exceptions with no signal; the keys are
chosen so that a replay or a second phone cannot create a duplicate day or visit. The geofence cannot be
bypassed by any writer. Costs: the distance is that of the coordinates the phone reports, so a
spoofed GPS passes; `audit_log` copies the whole row, so check-in coordinates are stored there
too (owner-readable, kept at least 3 years, ADR-012); an organisation outside India would need
`attendance_local_date` changed; there is no lower bound on `attendance_date`, so a long-offline
phone can back-fill, which the approval step is there to catch; and a supervisor unassigned
while offline can no longer check out the visit they opened.
## ADR-022 · Daily Reporting sync handlers: update in place, replay before permission
**Date:** 2026-10-18 · **Status:** Proposed · **By:** Anuradha (issue #63; contract agreed with Nikhil on #13)

**Context.** `sync_push` routes `daily_reports` and `report_photos` to handlers that
did not exist, so every report a phone sent came back `handler_unavailable`. Unlike
the stock ledger, a report is not insert-only: a draft pushed earlier is submitted
later, and a submitted report is edited, under the same `record_id`. The #35 guard
triggers already hold the lifecycle rules, and #13 agreed the handlers are
`SECURITY INVOKER`. Three things were open: where the report's `org_id` comes from,
what a reviewed report answers, and whether a replay is answered before permission.

**Decision.**
- H1. `sync_daily_reports` and `sync_report_photos` are `SECURITY INVOKER`. They read
  the payload, answer a replay, and insert or update under the caller's RLS. Every
  lifecycle rule stays in the #35 triggers, so web and phone follow one rule.
- H2. The report payload is the whole report. `org_id`, `site_id`, `report_date` and
  `status` are required; each field has one JSON type, so `"12"` is not a headcount.
  Status may only be `draft` or `submitted`.
- H3. The phone sends the report's `org_id`, because the composite key to `sites` needs
  it and Daily Reporting may not read `sites` itself. A `23503` on a report insert can
  only mean the site is not in that organisation (sites never sync from a phone), so
  the handler raises it as `22023`: `rejected`, never a retry loop.
- H4. An existing report by the caller, pushed with different content, is an `UPDATE`.
  The handler never answers `accepted` for an update that changed 0 rows: it re-reads
  the row and answers `conflict` / `reviewed` if it was reviewed meanwhile, otherwise
  `rejected` / `permission_denied`.
- H5. The handlers return two conflicts themselves: `reviewed` (the server's version is
  final) and `different_report` (this id already holds another site or date). The
  rest come from `sync_push`'s mapping: no reason `invalid_input`, un-submit
  `invalid_state`, a second report for the site and day `duplicate`.
- H6. **Replay before permission**, as Materials does (ADR-017). Private `SECURITY
  DEFINER` matchers (`daily_report_matches`, `report_photo_matches`) compare only the
  caller's own row and return a boolean. So a phone that missed an answer still hears
  `accepted` after losing the site. A reviewed report matches its submitted content,
  because the server holds exactly what the phone sent.
- H7. A photo's site and organisation come from its report, which this module owns, so
  the photo payload is exactly the #13 "same content". A report the caller cannot see
  is `retryable_error` / `missing_parent` (not synced yet), unless it is the caller's
  own (`is_own_daily_report`, definer, true only for the caller's reports): then the
  caller lost the site, and it is `rejected` / `permission_denied`.

**Consequences.** A report filed offline needs one record, a replay never writes, and a
stale phone cannot overwrite a reviewed report. Costs: the phone must send `org_id`
for a report; three small definer helpers are executable by `authenticated`, though
each speaks only about the caller's own rows; a photo for another user's report that
the caller cannot see retries with backoff instead of being refused, since under RLS
it looks the same as a report still on its way (the phone only sends photos of its
own reports); and the race in H4, a review landing between the read and the update,
is handled in code but not covered by a test, as the SQL suites run on one connection.

---

## ADR-023 · Pull: full refresh into mirrors owned by one user, through published views only
**Date:** 2026-10-19 · **Status:** Proposed · **By:** Nikhil (issue #49, review of #71)

**Context.** Capture screens need sites, materials and the roster with no signal.
ADR-018 left the download direction unplanned. Phones are shared (ADR-020), the
PostgREST row cap fails silently, and the server decides who sees what through RLS.

**Decision.**
- **Full refresh, not incremental.** When a supervisor is taken off a site, RLS
  simply stops returning it, and only a full refresh notices that. The assignment
  tables have no `updated_at` to page on. The data is small.
- **Three mirrors, in device migration 4,** all through published views, never a
  table of another module (ARCHITECTURE rule 4): sites from Sites' `site_details`
  (ADR-028), materials from Materials' `material_balances`, and the roster from
  Workforce's `worker_roster` (no phone number, no rate). Every column is named,
  never `*`, so a column added on the server reaches phones only by decision.
- **Sites:** `archived` ones are left out, since `can_record_on_site` refuses them.
  `completed` and `paused` stay, because a supervisor can still record on them. The
  materials and roster of a site the phone does not hold are dropped too.
- **The roster follows Attendance's D10 (ADR-021),** since the server is the
  authority. The mirror keeps each assignment's assigned and unassigned day in
  Asia/Kolkata, and `readRosterOn(date)` applies the same rule as
  `mark_all_present`: assigned on or before the date, and open or unassigned on or
  after it, both ends inclusive, active workers only, one row per worker. Open-only
  would drop a worker who left at 11:00 although the server still accepts them for
  that day, and would make an offline back-fill of yesterday impossible. It holds
  open assignments and ones closed in the **last 7 days** (a product choice, asked
  on #49), so an ex-worker's name does not stay on the phone for good.
- **One transaction, all or nothing.** Every page of every source must arrive and
  parse, or the old mirror stays whole. A failed write is a fixed `local_error`.
- **Paging by key, not by offset.** A page is the rows after the last key seen, in
  key order, so a row added or removed between pages cannot skip one or repeat one.
  The only end is an empty page, because a server may cap a page below the 1000
  asked for. A cursor that does not advance fails the pull instead of looping.
- **Owned by one user.** `mirror_state` records whose mirror it is. Reads for anyone
  else return nothing, so B never sees A's sites offline on a shared phone. Sign-out
  clears the mirrors once it has worked (`signOutAndClearMirrors`), and a failure
  to clear never fails the sign-out. The outbox is never touched.
- **One session per page.** Each page reads the session once, refuses if it belongs
  to someone else, and sends that session's token (as the push does, ADR-020). The
  user is checked again just before the write, so a sign-out that landed during the
  pull is not undone by it. That narrows the window rather than closing it, and
  clearing on sign-out covers the rest.
- **A save never joins a pull.** `enqueue` runs in a transaction, so a record saved
  while a pull is writing waits for it. A plain write would have joined the pull's
  open transaction, and been rolled back with it if the pull failed, or lost with it
  if the app was killed before it committed.
- **When:** after a sync run, at start and then at most every 5 minutes. Sync now
  forces one. Only a finished pull resets the clock.
- **What the screen says.** What the phone holds and how old it is stays on screen
  after a failed refresh, which is every refresh made offline, with a note that the
  refresh failed. The failure reason is never printed.
- **Quantities are integer thousandths,** which is exact for `numeric(…, 3)`, so the
  Materials screen's estimated balance (server balance plus outbox) adds up without
  float drift. A null or non-numeric value fails the pull rather than becoming 0.

**Consequences.** Capture screens get a consistent, per-user offline copy that is
never half-written, and the server's own roster rule decides who can be marked.
Costs: every refresh re-downloads everything, which is fine at pilot scale and an
ADR to revisit if data grows; an empty last page adds one request per source; the
mirror is at most about 5 minutes old while online, and as old as the last pull
while offline; a back-fill older than 7 days sees only who is still assigned; an
owner or project manager on a phone gets their whole organisation's roster, because
the mirror holds what RLS lets the user see although only supervisors can record;
and a copy that cannot be cleared on sign-out stays on disk, unreadable to the next
user, until the next pull replaces it.

---

## ADR-025 · Web review of daily reports: site names through a Sites view, no author names, no new write
**Date:** 2026-10-19 · **Status:** Proposed · **By:** Anuradha (issue #74; Sites view reviewed by Manish)

**Context.** The database side of Daily Reporting was merged (#35, #64) but no app shows a
report, so the in-app flag for a serious blocker or safety incident had nowhere to appear.
The web pages need the site's name. Daily Reporting may read Sites only through a published
view: `site_geofence` carries no name, and `site_timeline`, listed in `ARCHITECTURE.md`, does
not exist. `profiles` can be read only by their own user, so a manager cannot see who filed.

**Decision.**
- W1. Sites publishes `site_directory (id, org_id, name, status)`, `security_invoker`,
  select-only for `authenticated`. No address, pin or geofence. Archived sites stay listed so
  an old report keeps its site name. It is its own migration and commit, for Manish to review.
- W2. The pages write nothing except through `review_daily_report`. They add no table, policy
  or grant for Daily Reporting.
- W3. The list reads `daily_report_status`; the detail page reads `daily_reports`,
  `daily_report_revisions` and `report_photos` under the viewer's RLS. A draft never appears
  for anyone but its author, and the pages add no filter that could widen that.
  Membership of the organisation in the URL is checked with Identity's `is_org_member`;
  the pages read no Identity table, so the heading shows no organisation name.
- W4. Search params are validated: a uuid, one of three statuses, `flagged=1`, and real
  calendar dates. The default range is 7 days and the longest is 31; a longer range is cut to
  the 31 days ending at `to`, and a reversed or malformed one falls back to the default. Days
  are UTC dates, not the organisation's time zone. The list shows at most 200 rows.
- W5. Photos are shown through signed URLs valid 5 minutes, made on each render under the
  viewer's own session, so storage RLS applies. A photo whose file is not uploaded yet shows a
  placeholder.
- W6. The Mark reviewed button is drawn only when `can_review_site` is true, the report is
  `submitted` and the viewer is not its author. This is presentation: `review_daily_report`
  repeats every check and is the boundary.
- W7. No author names. A report filed by the viewer says "filed by you"; others say nothing.
  Showing member names needs an Identity view, which is Identity's decision.

**Consequences.** A manager can see and review reports with the history and photos, and the
flag finally has a surface. Costs: a second module's view had to be added in this PR; an
accountant has no site access, so sees an empty list (the dashboard hides the link from them);
managers cannot tell supervisors apart in the list until Identity publishes member names; the
UTC day can differ from the site's calendar day near midnight in India (UTC+5:30); and the
signed-URL and storage-read path is tested here only by the shim, so it needs one check against
a real Supabase project.
## ADR-024 · Schema guards: the non-negotiables are checked in CI, test-only
**Date:** 2026-10-19 · **Status:** Proposed · **By:** Anuradha (issue #72)

**Context.** `write_audit()` (ADR-008) has been attached to every business table, and
every table, view and definer function on `main` follows `CLAUDE.md`'s rules. But only a
reviewer reading each migration checked that. `attendance_corrections`, `wage_periods` and
`wage_lines` are next, and one forgotten line in any of them would leave a table unaudited
or open, with nothing failing.

**Decision.**
- G1. Two SQL suites read `pg_catalog` after every migration has been applied:
  `audit_coverage_test.sql` and `schema_guards_test.sql`. They cover every table, view,
  materialized view and `SECURITY DEFINER` function in `public`, so a new one is checked
  without anyone adding it to a list.
- G2. **Audit.** Every table that is not exempt has a `write_audit()` trigger `AFTER INSERT
  OR UPDATE OR DELETE FOR EACH ROW`, and a `uuid` `id`. The trigger must fire on every
  ordinary write: enabled or `ALWAYS`, never disabled or replica-only, with no `WHEN (…)`
  clause and no `UPDATE OF` column list. The exemptions are
  exactly three, and the suite asserts all three exist:
  - `audit_log` (ADR-008), which is the log itself;
  - `purge_log`, which is itself a log (ADR-012);
  - `rate_limit_counters`, which counts requests and records no change. It has RLS, no
    policies and no grants (ADR-012).
- G3. **Schema.** Every table has RLS on. Every view is `security_invoker`. There are no
  materialized views, since they cannot be invoker, and no foreign tables, since Postgres
  cannot enforce RLS on them. Every `SECURITY DEFINER` function sets
  `search_path = public`, and neither `PUBLIC` nor `anon` may execute it. Neither `anon` nor
  `authenticated` may DELETE or TRUNCATE a table, and `anon` has no table or column privilege.
- G4. A failure names the object and the rule it breaks. Each suite also breaks every
  rule on a probe object, and the main rules on real objects, and asserts the guard names
  exactly those. That proves the guard can fail.
- G4a. The test shim now grants everything in `public` to `anon` and `authenticated` by
  default, as a hosted project does. So a migration that forgets its `revoke all … from
  public, anon, authenticated` fails the guard here, instead of shipping open. Every
  existing suite passes with this default.
- G5. Test-only. A published `schema_guard_violations()` function, which an operator could
  run on the real project, was considered and declined: it adds public surface for a check
  CI already makes. Revisit when the team project exists (#58).
- G6. A new exemption is a line in the suite **and** an ADR saying why.

**Consequences.** The rules in `CLAUDE.md` that a migration can break are now enforced on
every PR, for every module, and the two week-1 audit rows can be ticked on evidence.
Costs: a module that truly needs a client DELETE, or a table with no audit, must argue it
in an ADR first. The guards run only against the test shim. It copies the hosted default
grants, but objects that exist only on the hosted project (extensions, Supabase's own)
are not checked until #58. And the checks are structural: a policy that is present but
too wide still needs a reviewer and the module's own role tests.
## ADR-027 · Worker import: the file is read in the browser, with read-excel-file
**Date:** 2026-10-19 · **Status:** Accepted · **By:** Ishant (review: Manish, Anuradha; #57)

**Context.** Contractors keep their worker register in Excel or CSV. The import needs
to read both, and the rows go to `import_workers()` (ADR-011 W8).

**Decision.**
- The file is parsed in the browser. Only the rows reach the server action, so the
  file is never uploaded or stored, and the server's job stays one RPC as the user.
- CSV uses our own small RFC 4180 reader. `.xlsx` uses `read-excel-file` (MIT),
  loaded only when someone picks an Excel file. Only the first sheet is read; `.xls`
  is not supported.
- The file is checked before sending: required columns, duplicate column names, an
  unclosed quote, a CSV not saved as UTF-8, date or TRUE/FALSE cells, more than 1000
  rows or 5 MB, and duplicate codes. Each message names the real file line. Values
  are checked by the database, row by row.
- Codes Excel stored as numbers are imported as text, with a warning about lost
  leading zeros, rather than refused.

**Consequences.** No file storage or server-side parser to secure. Costs:
`read-excel-file` has a single maintainer, which is a supply-chain risk (pinned in the
lockfile, reviewed on upgrade); old `.xls` files must be re-saved; and a leading zero
already lost by Excel cannot be recovered, only warned about.
## ADR-031 · Mobile sign-in: one gate in the layout, offline-safe session, no sign-up on the phone
**Date:** 2026-10-19 · **Status:** Accepted · **By:** Ishant (review: Manish, Anuradha, Nikhil; #56)

**Context.** The sync sender (ADR-018, ADR-020) sends nothing while no one is signed
in, and field capture must keep working with no signal (CLAUDE.md rule 6). Review of
#56 found that supabase-js returns no session offline once the access token expires,
and that an offline sign-out with an expired token did not clear the stored session.
On a shared phone that would save the next person's records as the previous user's.

**Decision.**
- M1. The sign-in gate lives in `app/_layout.tsx`, around every route, so a deep link
  (scheme `alarsio`) cannot reach a screen while signed out.
- M2. Offline with an expired token, the user stays signed in as the user in the
  stored session (`isAuthRetryableFetchError`). Only a refresh the server refuses, or
  a sign-out, ends the session. The session key is fixed (`alarsio-auth`) so the app
  can read it.
- M3. Sign-out always ends this phone's session: if supabase-js returns an error or
  throws, the app removes the stored session itself and reports signed out.
- M4. Sign-out never blocks (ADR-020). It warns with the user's unsent counts, split
  into rows that will send next time and rows that need a fix (ADR-016), and says so
  when it could not count.
- M5. No sign-up on the phone. People join through the invite link on the web
  (ADR-019), then sign in on the phone.
- M6. The signed-in screens are keyed by user id, so a sign-in mounts a fresh sync
  engine for that user. Overlapping runs during a switch are safe once the sender
  releases only its own batch (#67).

**Consequences.** A supervisor keeps capturing through a day with no signal, and a
shared phone hands over cleanly. Costs: offline, the app shows a user as signed in
whose token cannot be refreshed yet, so the sync line says it is waiting for a
connection (Nikhil, #69); a revoked user stays signed in on the phone until it next
reaches the server; and the session key change signs out anyone signed in before it.
## ADR-026 · Owner data export: every table read under the owner's RLS, one ZIP of CSVs
**Date:** 2026-10-19 · **Status:** Proposed · **By:** Anuradha (issue #76)

**Context.** Module 9's last row is "a customer can export all of their own data" (CUJ-6).
An export is by definition a read of every module's tables, but `ARCHITECTURE.md` rule 4
says one module reads another only through a published view, and only a few tables have
one. The rows also include worker names, phones and site locations (DPDP), and PostgREST
caps a response at 1000 rows.

**Decision.**
- E1. The export is a web feature, `/export` and `POST /export/download`, owner only. It
  reads every table **directly, as the signed-in owner**, with the normal Supabase client.
  RLS decides every row; there is no service-role key and no `SECURITY DEFINER` reader.
  This is a named exception to rule 4: read-only, owner-only, in one place
  (`apps/web/src/lib/export/`). Publishing an export view per module was declined: nine PRs
  across four owners for a copy of each table.
- E2. The tables and columns are a fixed list (`tables.ts`). A Vitest test reads
  `supabase/migrations` and fails when a table or column is neither in the list nor
  exempt; `apps/web/turbo.json` makes the migrations an input of that test. Exempt:
  `purge_log` and `rate_limit_counters`, closed to every client (ADR-012). Withheld:
  `invites.token_hash`, which the client may not select. `data_export_test.sql` checks
  the database side: `authenticated` may select every other column, and the export's query
  returns only the owner's organisation from every table.
- E3. One ZIP (`fflate`) of one CSV per table plus `manifest.csv` (rows per table, when,
  who, and a note where RLS shows the owner less than everything: their own profile only,
  no other user's draft reports, no photo files). Pages of 1000 by `id` (keyset), until a
  page comes back empty, so a lower server row cap loses nothing. Any failure returns no
  file. `write_audit()` stores whole rows (ADR-008), so a withheld column is also removed
  from `audit_log.old_data` / `new_data` for that table's rows: no invite token hash
  leaves the system.
- E4. CSV is RFC 4180, CRLF, UTF-8 with a BOM. A text cell starting with `=`, `+`, `-`,
  `@`, tab or CR gets a leading `'` (OWASP CSV injection); numbers and booleans do not.
- E5. `enforce_rate_limit` gains the key `export_org_data`, at most 5 per user per hour,
  called before any read so a failed export still counts. The route also refuses a POST
  whose `Origin` is another site.

**Consequences.** An owner can take all of their data out without asking us, and gets
exactly what they can already see. Costs: every new table or column fails the web test
until it is added to `tables.ts` or exempted with an ADR, so other modules' PRs touch this
module's file; the ZIP is built in memory, fine for 2–20 sites but to be streamed if a
pilot organisation outgrows it; photo files are not included; the export itself leaves no
record beyond the rate-limit counter (a `data_exports` table would be a new decision);
other users' profile names are absent because profiles are self-only. Under ADR-071 the
ZIP exports audit events without their snapshots. The `'` prefix
changes how a cell such as `-5 bags` reads back; and the route has been tested only with a
fake reader and the SQL suite, not against a hosted project (#58).

---

## ADR-028 · Sites publishes site_details, the full site record for the offline mirror
**Date:** 2026-10-19 · **Status:** Proposed · **By:** Manish (issue #49; asked for by Nikhil for PR #71)

**Context.** Offline Sync mirrors each user's sites onto the phone so a supervisor can pick a
site with no signal. It may read another module's data only through a published view
(`ARCHITECTURE.md` rule 4). Sites already publishes two views, both narrow on purpose:
`site_geofence` (`id, org_id, latitude, longitude, geofence_radius_m`, ADR-021 D9, pinned by
Attendance's tests) and `site_directory` (`id, org_id, name, status`, ADR-025 W1, "no address,
pin or geofence", pinned by `sites_directory_test.sql`). Neither has the address, and `site_timeline`,
listed in `ARCHITECTURE.md`, does not exist. Until now the mirror in #71 read the `sites` table.

**Decision.**
- S1. Sites publishes a third view, `site_details (id, org_id, name, address, status, latitude,
  longitude, geofence_radius_m)`, `security_invoker`, select-only for `authenticated`.
- S2. It is separate from the other two. Widening `site_directory` would reverse ADR-025 W1 and
  break `sites_directory_test.sql`'s column test; widening `site_geofence` would break D9 and
  Attendance's.
  Each view stays the least a consumer needs.
- S3. No row filter. It returns what `sites_select` (`has_site_access`) lets the caller read: an
  owner sees every site of their organisation, archived ones included with `status = 'archived'`,
  so the consumer decides. A project manager's, supervisor's or accountant's archived sites
  disappear because `archive_site` closes their assignments (project manager: ADR-061).
- S4. No `updated_at` on the view. `sites` has one, but `site_assignments` has none, and a site
  leaves a user's list when an assignment closes, which `sites.updated_at` cannot show. So an
  incremental pull is not possible and the mirror stays a full refresh (issue #49).
- S5. `ARCHITECTURE.md` lists it in the Sites row, and marks `site_timeline` as not built yet.

**Consequences.** The phone mirror no longer reads a table another module owns, and the three
views never drift into each other. Costs: three overlapping Sites views to keep in step if a site
column is renamed; the address and pin of every site a user can read are copied onto the phone,
so the device encryption and wipe-on-sign-out questions on #71 matter (not decided here); and a
later merge of the views into one would need Attendance's and Daily Reporting's agreement.

---

## ADR-029 · Sync status belongs to one user, and never says more than it has read
**Date:** 2026-10-19 · **Status:** Proposed · **By:** Nikhil (issue #68, review of #69)

**Context.** #69 added the sync status on the phone: counts, the refused records
with their reasons, and Sync now. It scoped them to the signed-in user only when
a user was passed in, and with none it covered every user. The app passed none.
Once sign-in (#56) merged, on a shared phone user B's screen would have listed
A's refused records, and B's Sync now would have reset A's backoff. That is the
leak ADR-020 closes, in a new place. The review also found the screen claiming
"all on the server" about counts it had failed to read, printing raw error text
(file paths, database messages), and a long list pushing Sync now off the screen.

**Decision.**
- **No user, no engine, no panel.** `startSyncEngine` requires a `userId`, and
  `HomeScreen` starts sync only when it has one. `listAttention` and
  `retryFailedNow` require an author and do nothing without one: no code path
  falls back to every user's records.
- **The engine belongs to its user.** Its transport counts anyone else's session
  as no session, so it claims and sends only that user's rows, and what the screen
  shows is what is sent. The user comes from the stored session (it works
  offline, even when the token has expired and the transport reports no session)
  through a context set by the sign-in gate in `_layout.tsx`. In that offline
  case the line says "Waiting for connection".
- **The line claims only what it has read.** "All your records are on the server"
  appears only after a successful read of the counts. A failed read says
  "Could not read your records on this phone", and a failed read is a state in the
  status (`loaded`, `readFailed`), not a swallowed error.
- **No raw error text on screen.** Internal failures map to one fixed sentence
  each (`local_error`, `invalid_envelope:*`, `bad_response`). Only a short server
  code (`server:` and up to 8 letters or digits) is echoed. A session change is not
  shown, since it is not this user's problem.
- **A long list scrolls.** The refused records scroll inside a bounded box, at most
  50 are kept, and the rest are counted as "and N more". Sync now stays on screen.
  A failed Sync now is a result, not a rejected promise.
- **Sync now clears the wait, not `attempts`** (ADR-016 amendment).
- **Accessibility.** The button's name follows its text ("Sending…" while it runs),
  its disabled colour keeps 4.5:1 contrast, and the line is a polite live region.

**Consequences.** A shared phone shows each person their own records only, and the
screen can no longer say something it has not checked. Costs: the screen shows
nothing at all, instead of everything, when the app has no user (which only
happens outside the sign-in gate); the user reaches the engine through a context,
which `_layout.tsx` (Identity's) must keep providing, and a test covers the screen
side of that; and a `failed` record still looks like a waiting one although it can
wait up to 30 minutes (ADR-016), which a later change can show as "next try in …".

---

## ADR-030 · Attendance corrections, day review and the approved-day lock
**Date:** 2026-10-20 · **Status:** Proposed · **By:** Manish (issue #28, PR 2 of 3; PS409 agreed on #13; review: Anuradha)

**Context.** ADR-021 built capture and left three things for the next PR: how an approved day
changes, who approves it, and what stops a phone from overwriting it ("a stale device cannot
overwrite an approved day", `ARCHITECTURE.md`; ADR-009 makes it a `conflict`). `attendance_corrections` is in `ARCHITECTURE.md` with no
columns, and `review_attendance_day` / `review_attendance_correction` are listed without
signatures. A correction ledger that is append-only still has to record who reviewed it.

**Decision.**
- **D1 · The review is a stamp on the correction row.** `review_status` (`pending`, `approved`,
  `rejected`), `reviewed_by`, `reviewed_at`, `review_reason`, written once by
  `review_attendance_correction()`. Clients hold no UPDATE or DELETE grant. A guard trigger allows
  exactly one pending-to-decided move and freezes every other column, for the table owner too;
  `audit_log` keeps both versions. Rejected: a separate reviews table (strictly insert-only, but a
  table not in `ARCHITECTURE.md`, with its own RLS, audit and policies).
- **D2 · One correction is one change to one entry**, with `old_*` and `new_*` for `status`,
  `overtime_hours` and `note` together, because status and overtime are tied by a constraint and
  cannot move one at a time. The entry is named by its natural key (site, date, worker), as entries
  name their day (ADR-021 D5), so a second phone's entry id cannot strand a correction. The old
  value is stamped by a trigger from the entry, never sent by the phone.
- **D3 · A correction is for an approved day only.** On an open or rejected day the supervisor edits
  the entry; a correction there would be a second way to do the same thing. A correction on any
  other day is `55000`. So a day with pending corrections can never be awaiting approval.
- **D4 · Rejected means "sent back".** Only an approved day is locked. The supervisor edits a
  rejected day and a reviewer decides again; there is no reopen function and no "resubmitted"
  flag. The entries' update policy therefore requires the day to be `status <> 'approved'`.
- **D5 · Owner and project_manager review only.** They cannot edit entries, un-approve a day or
  propose a correction (as agreed on #13). `review_attendance_day(day, approve, reason)` and
  `review_attendance_correction(correction, approve, reason)` are `SECURITY DEFINER`, check
  `can_review_site` themselves on a locked row, return `void`, and answer `42501` for both "no such
  id" and "not yours". A rejection needs a reason (`22023`); an approval may carry a note. An approved
  day is final: approving it again is a no-op that keeps the first reviewer, rejecting it is `55000`.
- **D6 · One pending correction per entry** (partial unique index, `23505`, which the router answers
  `conflict` / `duplicate`).
- **D7 · A stale correction is not applied.** Approving it when the entry no longer equals the old
  values is `55000`; the reviewer rejects it. Only an administrator's write can make one stale,
  because only an approved correction can change an approved entry.
- **D8 · The lock admits exactly one write.** A trigger lets an UPDATE of an approved day's entry
  through only when an approved correction exists whose old values equal the row's and whose new
  values equal what is written. There is no settable flag and no check of the role name, so a plain UPDATE, even
  the table owner's, raises unless it repeats a write an approved correction already made. Putting
  an applied correction back is a new correction. Known limit: after a revert cycle (A to B approved,
  then B to A approved) the first correction matches again, so a writer that bypasses RLS could repeat
  A to B; it writes only values a reviewer already approved, and no client reaches the trigger. The
  entry triggers are `SECURITY DEFINER` so RLS cannot hide the day or the correction from them.
  The day row is frozen once approved, and never goes back to open.
- **D9 · SQLSTATEs.** `PS409` a write the lock refuses (a late entry on an approved day, an
  UPDATE that reaches the table, a write to an approved day row); a plain supervisor UPDATE never
  gets there, because the policy matches 0 rows. `42501` no permission; `23514` a value rule,
  including a blank or over-long proposed reason; `23503` the entry is not there yet (the phone
  retries); `23505` duplicate; `22023` a blank or over-long review reason; `55000` a transition the state does not allow; `28000` not signed in. The late-entry lock is
  an AFTER INSERT trigger, so an unassigned caller gets `42501` first and is not told a day is
  approved.

**Consequences.** An approved day can only change through a reviewed, audited, reversible-by-new-row
correction, and every writer is bound, not only the phone. The approved-days view in PR 3 can read
entries as they stand, with corrections already applied, and the old value is in
`attendance_corrections`. Costs: "append-only" for corrections means immutable except one review
stamp; the lock needs `PS409` mapped in `sync_push` (not on main yet: until Nikhil adds
`when sqlstate 'PS409' then ('conflict', 'locked')`, a stale phone would be `retryable_error` and
retry forever, harmless only while no attendance handler exists); a worker with no entry on an
approved day cannot be added in this release; a manager cannot approve half a correction; an
offline correction that reaches the server before its day is approved is `rejected` /
`invalid_state`, and the supervisor edits the entry instead; there is no signal that a rejected day was fixed, so the
exceptions view must compare `attendance_entries.updated_at` with `reviewed_at`; and if #61 adds an
entry column for hourly pay, corrections must carry it too.

---

## ADR-032 · Attendance publishes approved days and site exceptions; wage readers see every approved day
**Date:** 2026-10-20 · **Status:** Proposed · **By:** Manish (issue #28, PR 3a of 3; columns agreed with Ishant on #61; review: Anuradha)

**Context.** `ARCHITECTURE.md` lists two Attendance views, "approved `attendance_days`" and
`site_exceptions`, with no columns. Wage Summaries (#61) asked for one row per worker per approved day,
with corrections applied. Both views are `security_invoker`, so they follow `has_site_access`, and an
accountant reads only sites where they hold an open assignment (`has_site_access`, ADR-007): a wage period built from the
view would silently miss every other site. ADR-030 left "how a fixed rejected day shows" to this PR. The
number: #90 asks to renumber a duplicate ADR-026 and needs ADR-031, so this one is ADR-032.

**Decision.**
- **D1 · Number.** ADR-032, leaving ADR-031 for #90.
- **D2 · `approved_attendance_days`** has exactly the columns #61 asked for: `org_id, site_id, worker_id,
  work_date, status, overtime_hours, approved_at, approved_by`. One row per entry of an `approved` day,
  all four statuses. `work_date` is `attendance_date`; `approved_at` / `approved_by` are the day's review
  stamp. Corrections are already applied, because an approved correction writes the entry (ADR-030 D8).
  More columns later are a `create or replace view` that appends.
- **D3 · Wage readers see every approved day.** Two SELECT policies, `attendance_days_select_wages`
  (`status = 'approved' and can_view_wages(org_id)`) and `attendance_entries_select_wages`
  (`can_view_wages(org_id)` and the entry's day is approved), add to the `has_site_access` ones. The owner
  and the accountant read every approved day of their organisation; nothing open or rejected is widened,
  no other role gains anything, no write grant changes. Rejected: leaving RLS alone (the silent
  undercount) and a `SECURITY DEFINER` wage function reading the tables directly (breaks rule 4).
- **D4 · `site_exceptions` is one row per exception**, with a `kind`: `geofence_check_in`,
  `geofence_check_out`, `visit_not_closed` (no check-out, checked in before today, IST),
  `day_awaiting_review`, `day_rejected`, `correction_pending`. Read from Attendance's own tables only.
- **D5 · No "attendance missing" kind.** There is no working calendar, so it would fire on every Sunday,
  holiday and paused site.
- **D6 · Columns:** `org_id, site_id, exception_date, kind, source_id, worker_id, raised_by, reason,
  distance_m, changed_since_review, raised_at`. No coordinates. `exception_date` is the day's date, or the
  IST date of the check-in for a visit; the view has no time window, a screen filters by date.
- **D7 · A fixed rejected day** shows `changed_since_review = true` when any of its entries has
  `updated_at > reviewed_at`. No new column.
- Writing through either view is refused (no write grant; neither view is automatically updatable, so
  Postgres answers `55000` before it checks the grant).

**Consequences.** Wage Summaries reads one published view and never re-implements corrections, and an
accountant's wage run covers every site. A reviewer has one list for the day's loose ends. Costs: an
accountant with no site assignment can now read every approved day's statuses, overtime and notes in
their organisation (the payroll job needs them); an approved correction can change a day already inside
a locked wage period, and the view shows the new value, which #61 must handle; `site_exceptions` grows
without bound (geofence rows never resolve) until a screen filters by date; `visit_not_closed` depends
on `now()`, so the same row appears at IST midnight without any write; `changed_since_review` cannot tell
a real fix from an edit that changed nothing material.

---

## ADR-033 · Attendance sync handlers: replay before permission, the lock answered in the handler
**Date:** 2026-10-20 · **Status:** Proposed · **By:** Manish (issue #28, PR 3b of 3; contract agreed with Nikhil on #13; review: Anuradha)

**Context.** `sync_push` routes `site_visits`, `attendance_days`, `attendance_entries` and
`attendance_corrections`, but no attendance handler exists, so all four entities answer
`retryable_error` / `handler_unavailable`. The lock from ADR-030 raises `PS409`, and `sync_push`
has no clause for it yet, so a stale phone would retry forever. #13 agreed the handlers are
`sync_<table>(p_record_id uuid, p_payload jsonb) returns sync_result`, `SECURITY INVOKER`, and
Daily Reporting's handlers (ADR-022) set the pattern: validate, answer a replay, write under RLS.
ADR-031 is held for #90 and ADR-032 is taken by #95, so this one is ADR-033.

**Decision.**
- **D1 · The handler answers `PS409` itself.** In `sync_attendance_entries`, the only handler whose
  writes the lock can refuse, the insert and the update each sit in a block that catches `PS409` and
  returns `('conflict', 'locked')`; the block rolls the refused write back, so nothing is left.
  `sync_attendance_corrections` has the same catch defensively, though nothing raises it there today;
  visits and days cannot reach `PS409`. We do not edit `sync_push` (Nikhil's module). The catches go
  once his router clause lands.
- **D2 · A visit push is the whole visit**, check-in always and check-out when there is one, because
  the outbox keeps only the latest save per record (ADR-022). The handler inserts the check-in if
  missing, then sets the check-out once. It compares only the fields the payload carries (ADR-021
  D6), so replaying the check-in after the check-out is `accepted`. It answers two conflicts itself:
  `checked_out` (the visit already has another check-out) and `different_visit` (this id holds
  another check-in).
- **D3 · A second phone is a conflict only when it disagrees.** An entry for the same worker and
  day under another id (ADR-021 D5) with the same status, overtime and note is `accepted`; with
  different values it is `conflict` / `duplicate`, and the first writer wins.
- **D4 · A `23503` that can never resolve is `rejected`.** The handler reads the constraint name
  (`GET STACKED DIAGNOSTICS`): the site FKs and `attendance_entries_worker_fk` mean "not in this
  organisation" and are re-raised as `22023`, as in ADR-022 H3. A missing day or entry stays
  `23503` (`retryable_error` / `missing_parent`), because it can still arrive in the same outbox.
- **D5 · Replay before permission**, as ADR-022 H6 and Materials (ADR-017). Four `SECURITY DEFINER`
  matchers (`site_visit_matches`, `attendance_day_matches`, `attendance_entry_matches`,
  `attendance_correction_matches`), outside the public surface but executable by `authenticated`
  because the handlers run as the caller, compare only a row the caller wrote and return a boolean.
  A phone that missed an answer still hears `accepted` after losing the site. An entry is the one
  row someone else can change after the caller wrote it (another supervisor, or an approved
  correction), and `recorded_by` does not move, so `attendance_entry_matches` also requires
  `updated_at = created_at`: it answers only while the entry holds exactly what the caller wrote.
  Without that, a caller who lost the site could call it through `/rpc` with guessed values and
  learn what others wrote (found in the security review of this PR).
- **D6 · An entry update that changes 0 rows is never `accepted`.** The update policy hides an
  approved day's entries, so the `UPDATE` matches nothing and raises nothing (ADR-030). The handler
  re-reads the day: `approved` is `conflict` / `locked`, anything else is `42501`. This is the
  "stale device cannot overwrite an approved day" case from ADR-009.
- **D7 · The branch is cut from `origin/main`, independent of #95.** The handlers need nothing from
  the views; only the module-4 note and this list share files, and whichever merges second
  resolves those small text conflicts.
- **D8 · The phone's dates and times are read as written, never on the server's clock.**
  `attendance_date` must be `YYYY-MM-DD`, and `check_in_at` / `check_out_at` ISO 8601 (`22P02`),
  because a bare cast would take `today`, `now` or `epoch` and read the server's clock (ADR-021 D7).
  Numbers are cast to their column's precision (coordinates to 6 decimals, overtime to 2), so the
  value a replay is compared on is the value stored.

**Consequences.** Attendance captured offline is accepted end to end on the server, a replay never
writes, and a stale phone cannot overwrite an approved day. Costs: the `PS409` catch sits in
`sync_attendance_entries` (twice) and, defensively, in `sync_attendance_corrections` until Nikhil's
router clause lands (#96 added it and has merged, so the catches are now redundant but harmless; a small follow-up removes them); four definer matchers are executable by `authenticated`, though each speaks
only about the caller's own rows; the replay of a supervisor's own unanswered entry edit, after they
lose the site, is `rejected` / `permission_denied` instead of `accepted` (D5); a second phone that marked a
worker differently hears `conflict` / `duplicate`; a supervisor unassigned while offline cannot
check out, since check-out is a write under RLS (the ADR-021 cost); the race in D6, a day approved
between the read and the update, is handled in code but not covered by a test, as the SQL suites
run on one connection; and order inside the outbox matters only for latency, since an entry that
arrives before its day retries with backoff and then lands.

---

## ADR-035 · Wage Summaries: a snapshot per period, one day per worker per date, locked means frozen
**Date:** 2026-10-20 · **Status:** Proposed · **By:** Manish and Ishant (issue #61; proposals 1-9 posted by Ishant 2026-10-19, Manish's answers on the same issue; review: Anuradha)

**Context.** Issue #61 left five decisions open (leave, overtime, hourly workers, rounding, overlap), and Ishant
proposed nine answers against what Attendance stores: a status, `overtime_hours` 0 to 8, no hours-worked column
(ADR-021), and `approved_attendance_days` (ADR-032). Checking them against that view found two things the proposals
did not cover: one worker can have an approved entry at two sites on the same date (entries are unique per site,
date and worker, and a worker may be open at several sites), and an approved correction, or a day approved late,
changes what the view shows for a date inside a locked period (ADR-032 consequences).

**Decision.**
- **D1 · Leave is unpaid.** `leave` and `absent` pay 0. A paid leave day is an adjustment with a reason.
- **D2 · Payable days are per worker per date, capped at 1.** `present` is 1, `half_day` 0.5, summed across sites and
  capped at 1 on a date, the earlier site (by site id) using the day first. Overtime hours add across sites and are
  capped at 8 paid hours a date (`wage_max_overtime_hours()`), the earlier site again first; the hours as recorded are
  kept beside the hours paid.
- **D3 · Hourly workers use a standard 8-hour day.** `present` is 8 h, `half_day` 4 h, times the hourly rate. No Attendance
  column is added (ADR-030: it would have to flow through corrections). The 8 is `wage_standard_day_hours()`.
- **D4 · Overtime is hours x hourly basis x 2.** The basis is day rate / 8 for a daily worker, the rate for an hourly one.
  The 2 is `wage_overtime_multiplier()`, fixed in the MVP. **The 2 has not been checked against state rules.**
  Overtime is hours beyond the normal day (beyond 4 on a half day); Attendance does not define it, so this is the definition.
- **D5 · The rate is the one in force that day**, `worker_rate_on(worker, work_date)`. A payable day with no rate is
  "no rate", never 0, and blocks `lock_wage_period`. A `leave` or `absent` day needs no rate.
- **D6 · Rounding.** Each day's amount is kept unrounded; a line's pay and overtime are each rounded once, to the paisa
  (`numeric(12,2)`), and the total is pay + overtime + adjustments. The export prints the same figures as the screen (one
  formatter, summed in whole paise).
- **D7 · Periods of one organisation do not overlap**, by an exclusion constraint on `daterange(start, end, '[]')`
  (needs `btree_gist`). A week is 7 days from any start; a month is a whole calendar month.
- **D8 · A period is per organisation**, one line per worker, with a per-site breakdown of the days and overtime hours
  paid (`wage_summary_by_site`). Amounts live on the worker line.
- **D9 · Pay type** is fixed once a worker has a rate (ADR-011 W11), so the basis of every past rate is known.
- **D10 · A locked period is a snapshot.** `wage_line_days` keeps, per worker, site and date, the status and hours
  Attendance published, the rate and the day's amounts. A locked period never re-reads the view; a trigger refuses any
  write to its lines, days or adjustments, the table owner included. `lock_wage_period` recalculates first, so the
  snapshot is the view at the moment of the lock.
- **D11 · Attendance changing after the lock is reported, never applied.** `wage_period_attendance_changes(period)`
  compares the snapshot with the live view: `changed` (a correction or a rate) and `approved_after_lock` (a day approved
  after the lock). The difference is paid as an **adjustment with a reason in the next open period**, or the owner
  reopens. Attendance does not refuse corrections for locked dates: it cannot read `wage_periods` (dependencies point
  down), and the record would stay wrong.
- **D12 · Who.** `owner` and `accountant` (`can_view_wages`) create periods, calculate, lock and add adjustments. Only
  the `owner` reopens, with a reason of 1-500 characters; an accountant gets `42501`, the same as anyone else. A project
  manager and a supervisor read zero rows of every wage table and view.
- **D13 · Tables and one Workforce view.** `ARCHITECTURE.md` named `wage_periods` and `wage_lines`; the issue's
  "adjustment and reopen history" and the per-day snapshot add `wage_line_days`, `wage_adjustments` and
  `wage_period_reopens`. Adjustments and reopens are append-only for every writer. Lines and days are computed by
  `SECURITY DEFINER` functions that check the caller; no client can write them. Nothing is ever deleted. Wage Summaries
  reads Workforce through `worker_rate_on` and a new published view, `worker_pay_basis` (`id, org_id, code, full_name,
  pay_type`, `security_invoker`), never the private `workers` table. `worker_roster` could not serve: it is one row per
  assignment and follows site access, so an accountant with no assignment reads nothing from it. The view belongs to
  Workforce (Ishant) and is listed in `ARCHITECTURE.md`.
- **D14 · A period is locked only after it has ended.** `lock_wage_period` refuses (`55000`) while the period's end date
  is today or later in Asia/Kolkata, so no later approval lands outside a snapshot of a week that was still running. A
  day approved after the lock for a date inside it still shows as `approved_after_lock` (D11). Open days before the end
  date are not checked: Wages cannot see them (it reads approved attendance only), so managers finish their approvals
  first.
- **SQLSTATEs.** `42501` not permitted (also for a period that does not exist); `55000` the period is locked, is not
  locked (reopen, changes), or has payable days with no rate; `22023` a blank or over-long reopen reason; `23514` a bad
  period shape, a zero amount or a bad adjustment reason; `23P01` an overlapping period; `23503` an adjustment for a
  worker with no line. An adjustment is at most 10,00,000 rupees either way, so a line total always fits
  `numeric(12,2)`.

**Consequences.** Wage Summaries reads one published Attendance view, one Workforce view and one Workforce function, and
never re-implements corrections, and a locked wage run can be reproduced for any date. Costs: a worker with no entry and
one marked absent both pay 0 and the summary cannot tell them apart; an hourly worker who works 6 hours must be marked
`half_day`, or is paid 8; a worker with no attendance in a period has no line, so no adjustment can be added for them in
it; the caps give a day and the first 8 overtime hours to the first site by id, which is arbitrary but stable; a correction
after a lock needs a person to notice the report and add an adjustment, nothing is paid automatically; a draft
recalculation only upserts, so it relies on an approved day never leaving `approved_attendance_days` (true today: ADR-030);
`btree_gist` is created in `public`; the web export writes its own minimal `.xlsx` (no library); the after-lock report
shows at most 1000 changes and says so; and the overtime multiplier of 2 is unverified, which is why this ADR stays
Proposed until it is checked against the state rules and Ishant agrees on #61. `wage_lines` and `wage_line_days` are a
derived snapshot, upserted while a period is a draft and frozen once locked; only `wage_adjustments` and
`wage_period_reopens` are ledgers.

---

## ADR-040 · Nobody reviews a day they recorded or a correction they proposed, checked in the review functions
**Date:** 2026-10-20 · **Status:** Proposed · **By:** Manish (issue #80 AC 3; the web screen is PR #100; review: Anuradha)

**Context.** `review_attendance_day` and `review_attendance_correction` (ADR-030 D5) checked only
`can_review_site`. "Nobody reviews a day they recorded" held because recorders (`supervisor`) and
reviewers (`owner`, `project_manager`) are different roles, and one person has one role per
organisation. An owner can change a member's role (`grant update (role) on memberships`), so a supervisor
made a project manager could approve or reject days they recorded, and nothing in the database said no.
The web pages hide the controls (ADR-039 W8), which is presentation only.

**Decision.**
- **S1 · The check is in the two functions**, right after the permission check, so it answers before any
  state rule (a blank reason, "an approved day cannot be rejected") and before the no-op for an already
  decided record. It is `42501`, the same as "not yours", so the web messages and the router are unchanged.
- **S2 · A day** is refused to a caller who opened it (`attendance_days.recorded_by`) or who recorded any
  of its entries (`attendance_entries.recorded_by`, same site and date).
- **S3 · A correction** is refused to its proposer (`proposed_by`), also when it is already decided.
  It is **not** refused for a day the caller recorded: that is a different act on a different row, and the
  day was approved by someone else. This matches the web page, which tests the same two things.
- **S4 · No new column, table, grant or role.** The two functions are replaced (`create or replace`) with
  their bodies plus the check; grants and `SECURITY DEFINER` / `search_path` are unchanged.

**Consequences.** The rule is now a database fact, so a hand-made call by a promoted supervisor fails and
leaves no audit row. Costs: a person who recorded on a site and is later made a reviewer can never review
those days, and if they are the only reviewer, the owner must; an entry a reviewer recorded blocks the whole
day for them, even if a colleague opened it; the check reads `attendance_entries` on every day review (an
indexed lookup on site and date); and it binds only the recorder's own account, so a person with two
accounts is not stopped, which no database rule can do.

**Known gap: an edit is not recording.** `attendance_entries.recorded_by` never moves on an update, and
any supervisor assigned to the site may edit another supervisor's entry on a day that is not approved. If
supervisor A opens a day and records it, B changes several entries, and B is later made a project manager,
B may review that day even though B wrote some of its figures. Closing it needs an `updated_by`-style column
on `attendance_entries`, or a read of `audit_log`, which another module owns; either is a decision of its own
and is not in this change. `attendance_self_review_test.sql` [3.09] pins today's behaviour, so the gap is on
record and a later fix changes that case on purpose. A day the reviewer opened that has no entries is
refused ([2.12b]), so the opener rule stands on its own.

---

## ADR-039 · Web review of attendance: one list, one detail page, no new write, and a self-review gap the database does not close
**Date:** 2026-10-20 · **Status:** Proposed · **By:** Manish and Anuradha (issue #80; reviewer: Ishant)

**Context.** The database side of Attendance review is on `main` (ADR-030, ADR-032) but no screen
uses it, so a day stays `open` until someone calls the functions by hand. Issue #80 asks for the
manager's screen, shaped like the daily-report review (ADR-025), and says "nobody reviews a day
they recorded". `review_attendance_day` and `review_attendance_correction` check only
`can_review_site`; they never compare `recorded_by` or `proposed_by` with the caller. The rule holds
today because the role sets are disjoint (`can_record_on_site` is `supervisor`, `can_review_site` is
`owner` / `project_manager`, one membership per person per organisation), but an owner may change a
member's role, so a supervisor made a project manager can review days they recorded.
ADR-031 is held for #90 and ADR-034 to ADR-038 are taken, so this one is ADR-039.

**Decision.**
- **W1 · Routes.** `/attendance?org=` is the list and `/attendance/[id]?org=` the day (its id is the
  day's id), as `/reports`. `/attendance` joins `SIGNED_IN_ONLY`, and the dashboard links to it for
  `owner` and `project_manager` only.
- **W2 · No new write, no migration.** The pages write only through `review_attendance_day` and
  `review_attendance_correction`, and never through `.from(...)`. They add no table, view, policy or grant.
- **W3 · What a row is.** One row per (site, date): the day when there is one, plus a row for a date that
  has flagged exceptions and no day (a visit with no attendance opened), which has no link. Reads are
  `attendance_days`, `site_exceptions`, and on the day page `attendance_entries` and
  `attendance_corrections`, all under the viewer's RLS; site names come from `site_directory` (ADR-025
  W1) and worker names from `worker_roster`, de-duplicated by worker. Membership is checked with
  `is_org_member`, and whether to draw the buttons with `can_review_site`.
- **W4 · Needs review** is the default filter: a day that is `open`, or `rejected` and edited since
  (`changed_since_review`, ADR-032 D7), or has a pending correction. A geofence or not-closed exception
  on an approved day does not count, because those rows never resolve (ADR-032 consequence), and nor does
  a date that has only such a flag and no day at all: it has nothing to approve and no way to clear the
  flag, so it shows under "All" only. Rows are newest date first; within a date, flagged rows, then rows waiting,
  then site name.
- **W5 · Time.** "Today", the default range and every timestamp are Asia/Kolkata and say IST (ADR-021),
  unlike the reports pages, which are UTC. The default range is the 31 days ending today, and the longest
  is 31, because a day left unreviewed for ten days is exactly what a manager must see.
- **W6 · Reason.** One form per decision with Approve and Reject buttons and one reason box. A reject with a
  blank reason, and any reason over 500 characters after trimming, is refused before the database is
  called; an approve may carry a note. Errors are fixed messages chosen by SQLSTATE
  (`42501`, `22023`, `55000` with separate texts for a day and a correction); `28000` goes back to sign-in.
- **W7 · No names of people.** A day or correction by the viewer says "you"; others say nothing
  (ADR-025 W7).
- **W8 · AC 3 in this PR is presentation.** The day's Approve / Reject form is drawn only when the viewer
  neither recorded the day nor any of its entries, and a correction's only when the viewer did not propose
  it; otherwise the page says someone else must review. The database check is **not** part of this PR.
  The follow-up is PR #101 (ADR-040): a migration that makes both functions answer `42501` for a self-recorded day or a
  self-proposed correction, with SQL tests, as its own PR for Attendance's owner.
- **W9 · Where decided.** Corrections are decided on the day's page, one small form each, not on a page of
  their own.

**Consequences.** A manager can see what needs a look and decide it, and the same wording and layout as
the report review makes the two screens feel alike. Costs: until the follow-up migration lands, AC 3's
"nobody reviews a day they recorded" is true only by role separation and by the hidden buttons, and a
promoted supervisor who posts the form by hand is accepted; an accountant can open `/attendance` and read
approved days (ADR-032 D3) but never sees a control; the list reads all days of a 31-day window (capped at
1000, a cap that 20 sites do not reach) and two ordered exception queries of up to 1000 rows each (waiting
corrections and sent-back days apart from geofence and not-closed flags, so a flood of flags cannot push a
waiting correction out); the site, the dates and open / rejected / approved are filtered in the database,
but "Needs review" and "All" are applied after the read, so when a cap is reached the oldest rows are the
ones cut, and they may need review (the page says which cap was hit); an exception-only row cannot be
opened; the list shows no per-day entry counts; the decision logic in
`lib/attendance` and the two actions (mocked client) have unit tests, but no test renders a page or the
form, and none has been driven against a real Supabase project.
## ADR-034 · Sites web, part 1: list, create, edit, status and archive, with no new database surface
**Date:** 2026-10-20 · **Status:** Proposed · **By:** Manish (issue #78, PR 1 of 2; review: Ishant)

**Context.** The Sites tables, policies and `archive_site()` are merged (ADR-007) but no screen
exists, so a site can be made only in SQL. #78 also asks to assign and remove supervisors, which
needs member names. `profiles` is readable only by its own user and Identity has not yet published a
member-names view (on no branch on 2026-10-20), so #78 is split: this PR is everything that needs no
names; PR 2 is assignment, after Identity's view.

**Decision.**
- W1. Routes: `/sites?org=` (list), `/sites/new?org=` and `/sites/[id]?org=` (edit, status, archive).
  `/sites` joins `SIGNED_IN_ONLY`. A viewer is let in only when Identity's `can_manage_sites(org)` is
  true; the dashboard shows the link to `owner` and `project_manager` only. This is presentation; RLS
  and `archive_site` repeat the check.
- W2. The pages write only through the existing grants: `sites` insert of six columns (the grant also allows `status`, which is not sent), update of five
  detail columns, update of `status` alone, and `archive_site()`. No migration, no new view.
- W3. The insert does not read its row back. `has_site_access` is `STABLE`, so `insert(...).select()`
  would evaluate `sites_select` on a row its snapshot cannot see. A created site returns to the list.
  A new site is `planned` (the column default); the create form has no status field.
- W4. Status is a separate action from the details, so a status move cannot overwrite a concurrent edit
  and the audit row shows one changed column. `archived` is refused in code and by `sites_update`'s
  WITH CHECK. Edits and status moves filter on `id` and `org_id`; 0 rows reads as `site_not_allowed`.
- W5. Archive has a confirm step: a server-rendered view (`?confirm=archive`) that says what it does,
  with a POST button. Visiting it changes nothing. It calls `archive_site()` only.
- W6. Coordinates are plain decimals read to 15 places and rounded to the 6 the column keeps; the
  range is judged after rounding, as the database does. Radius is a whole number, 50 to 2000. Text is
  trimmed and counted in characters. All of it is checked in code first to give a specific message; the
  database CHECKs stay the boundary.
- W7. "Find on map" is a Google Maps link built from validated numbers, `rel="noopener noreferrer"`.
  Coordinates leave the app only when someone clicks it.
- W8. The pages read no Identity table (ADR-025 W3), so the heading shows no organisation name.
- W9. Errors map by SQLSTATE to fixed codes in `lib/messages.ts` (`42501` forbidden, `23505` name
  taken, anything else generic).

**Consequences.** Owners and project managers can set up and retire sites without SQL, and the
Attendance, Reporting and Materials screens finally have sites to point at. Costs: assignment is not
possible from the web until PR 2, so a supervisor still gets a site through SQL; two managers editing
one site at once is last-write-wins (`updated_at` is not in the grant); an error on create or edit
returns to a form with its values cleared, as the Materials form does; archiving needs two clicks and
cannot be undone; a manager with several organisations sees no organisation name on these pages;
the "not read back" rule (W3) rests on reading the function's volatility, not on a test against a
real project; and the pages themselves are covered by unit tests of the actions and input rules only,
not run against a real Supabase project.
## ADR-034 · Attendance on the phone, PR 1: check in and out, offline, with the location read on the tap
**Date:** 2026-10-20 · **Status:** Proposed · **By:** Manish (issue #79, PR 1 of 3; review: Nikhil, because it touches the mirror and the outbox)

**Context.** #79 is the supervisor's side of ADR-021: check in with no signal, mark everyone, fix
exceptions, check out. It is too big for one PR. PR 1 is check in and check out; PR 2 is the day register
(mark-all and exceptions); PR 3 adds the approved-days mirror, the read-only approved day and corrections,
and closes #79. The mirrors already give the phone the assigned sites (with pin, radius and status) and the
roster by date (ADR-023), but not the site's `org_id`, which every Attendance payload names, and nothing of
what the server holds for a day. The server cannot take a check-in with no coordinates.

**Decision.**
- **D1 · Location.** Asked at the first check-in tap, after a screen that says why (once, on the tap, never
  in the background), then the phone's own prompt, foreground only. One `getCurrentPositionAsync` per tap
  and a 15 s limit of our own (the library has none). The `LocationProvider` interface has no watch and no
  background call. If the permission is denied, services are off, there is no fix or it fails, a reason is
  mandatory and the visit is sent at coordinates **0, 0** with the reason prefixed `Location not shared: `.
  The server then measures thousands of km, flags it outside and keeps the reason, so it is never silently
  accepted. Rejected: nullable coordinates with an explicit flag (a migration, an ADR-021 D8 change, a handler
  and `site_exceptions` change: a PR of its own, listed as a follow-up) and refusing a check-in without
  location (breaks the issue's AC 6).
- **D2 · Mark-all offline** (built in PR 2). The phone writes the records itself, as ADR-021 says: one
  `attendance_days` record, and one `attendance_entries` record per worker from `readRosterOn(site, date)` who
  has no local entry yet, status `present`, overtime 0, in one local transaction. It never overwrites an
  exception. Rejected: a bulk record (a new sync entity) and an online-only action.
- **D3 · The estimate.** The server's haversine on the six-decimal coordinates that are sent, against the
  mirrored pin and radius, "on the radius is inside". Inside saves at once; outside shows the distance, the
  limit and the GPS accuracy and saves nothing until a reason is given. The database decides: if the two ever
  disagree, the verdict `rejected` / `invalid_input` shows as needs attention, and "Add a reason and send again"
  re-saves the same record id (re-queued, ADR-016). The reason goes on the latest leg of the visit only, because
  changing an already accepted check-in would be `conflict` / `different_visit` (ADR-033 D2).
- **D4 · `org_id` on the mirror.** `mirror_sites.org_id`, device migration 5, nullable so a phone keeps the
  sites it holds; the pull selects it from `site_details` (it was already published) and a row without it fails
  the whole pull. A site with no `org_id` yet cannot be checked in to, and says "Connect once to refresh your
  sites". This is Offline Sync's file, changed additively here with Nikhil's review. `listRecords(db, author,
  entity, { siteId })` is added to `outbox.ts` the same way, so a screen can read its own records back; it
  never falls back to every user's rows (ADR-020).
- **D5 · An open visit from an earlier day** shows with its date, can be closed (with the time and place of
  that tap), and does not block a new check-in (ADR-021 D12).
- **D6 · Wiring.** `expo-location` (Expo's resolver, SDK 57), the plugin text in `app.json`. The attendance
  routes cannot reach the sync engine, which the home route starts, so a screen re-reads the outbox every
  3 s to show a verdict and a saved visit leaves on the next trigger (foreground, reconnect, 60 s). The home
  screen (`HomeScreen.tsx`, `app/index.tsx`, Offline Sync's) gets an optional Attendance button, shown only to a
  signed-in user. One tap runs at a time: a second tap while the first is still reading the location or saving
  does nothing, so a double tap cannot save two visits.
- **D7 · Words.** A visit says "Saved on this phone, waiting to send" until the record is `synced` (the server's
  `accepted` verdict), then "On the server"; `failed` is "Could not send yet. Will retry."; `conflict` and
  `rejected` are both "Needs attention" with a plain reason (#68). No raw code or error text is shown.

**Consequences.** A supervisor can check in and out with no signal, and the only record is an outbox row that
survives a restart. Costs: a no-location visit stores 0, 0 and a distance of thousands of km in the row and in
`audit_log`, and the reviewer sees "outside the fence" rather than "no location"; the estimate can differ from
the server at the exact edge and after a radius change; a visit has one outbox row, so a rejected visit whose
fault was in the check-in leg gets its reason on the check-out leg and is refused again; the phone does not know
the role, so an owner or project manager's check-in is sent and comes back `permission_denied`; the phone's
only knowledge of its own visits is the outbox, so a visit made on another phone, or before a reinstall, is not
shown; a screen's saved visit waits for the next sync trigger (up to a minute) until the engine is exposed
through a context; a phone updated offline shows "Connect once to refresh your sites" until one pull; and
the `FEATURES.md` module 4 row "Check in and check out; location captured only on that tap" stays unticked
until it runs on a phone against the team project (#58).

---

## ADR-036 · Daily report on the phone, PR 1: drafts and submits through the outbox, a reason for every change after submit
**Date:** 2026-10-20 · **Status:** Proposed · **By:** Anuradha (issue #81, spec on the issue; review: Manish)

**Context.** The server side of offline filing has been in place since #63 (ADR-022), but no screen on the
phone saved a report, so "Save as an offline draft" and "File a report" stayed unticked. The phone needs the
site's `org_id` for every report payload (ADR-022 H3), which the mirror gains in #102 (device migration 5);
this PR is stacked on it. Four things were open: where a draft lives, which day a report is for, when an edit
needs a reason, and what the screen may say before the server answers.

**Decision.**
- D1. **Drafts go through the outbox too**, as `daily_reports` with status `draft`. No local draft table and no
  device migration. A draft reaches the server, where only its author can see it (ADR-013 R1), and is later
  submitted under the same record id, which the handler already treats as an update. The phone keeps one record
  per author, site and IST day, and finds it again through `listRecords`, so a restarted app reopens the same
  report.
- D2. **The day is the phone's IST day.** The screen opens today's report. Earlier reports of this user that are
  still drafts, or that the server refused or kept its own version of (except a reviewed one, which is final), are
  listed under "Not finished" (at most ten) and open on their own day. A day in the future, or one that is not a calendar day, opens today.
- D3. **The phone repeats the database's limits before saving,** and writes nothing when one fails: headcount a
  whole number 0–1000, work done 4000, blockers 2000, plan 2000, reason 500 (ADR-013 R4). Text is counted in code
  points, as `char_length` counts it, not UTF-16 units. A submit needs headcount and non-blank work done. A
  serious blocker needs blocker text on a draft too, because `daily_reports_serious_blocker_explained` has no
  status condition. The server stays the boundary.
- D4. **Once submitted on this phone, every change needs a reason**, sent as `edit_reason`. The phone cannot tell
  whether the server already holds the submitted version (it may be in flight), and the handler's insert never
  reads `edit_reason`, so a reason sent ahead of the first submit is harmless. Save draft is gone after Submit,
  since a report cannot go back to draft. A change that changes nothing is refused on the phone. A report the
  server answered `conflict` / `reviewed` is read-only (ADR-013 R5).
- D5. **"Submitted" only for a submitted report the server accepted** (ADR-009). Waiting rows say "Saved on this
  phone, waiting to send"; a synced draft says "Draft on the server, only you can see it"; `conflict` and
  `rejected` say "Needs attention" with one fixed sentence per code (`reviewed`, `duplicate`,
  `different_report`, `invalid_input`, `invalid_state`, `permission_denied`), and the shared wording otherwise.
  No raw error text (ADR-029).
- D6. **A serious blocker or a safety incident shows a banner before submit** saying the report will be flagged
  to managers. In-app only (ADR-013 R3).
- D7. **Headcount is typed for now.** Pre-filling it from the day's attendance entries waits for the phone's
  mark-everyone-present (#79); it is a follow-up, and the "File a report" row stays unticked until then. *The pre-fill
  is in #109 (ADR-038); it counts entries once the phone records them.*

**Consequences.** A supervisor can save, finish and submit a report with no signal, and the only record is an
outbox row that survives a restart. Costs: every draft save is also sent, so the server holds the author's
drafts and `audit_log` records each one (ADR-013 already notes the owner can read draft text there); a second
supervisor's report for the same site and day is answered `conflict` / `duplicate` and has to be sorted out by a
manager, since the phone cannot see the other report; a reason is asked for an edit the server may never have
seen, and is then dropped by the insert; the phone knows only its own outbox, so a report filed on another phone
or before a reinstall is not shown, and a second report for that day would be a duplicate; a lookup scans at most
400 of the user's reports per site, newest first; photos are #81 PR 2; and the time-to-submit telemetry in the PRD
is not built.

---

## ADR-037 · Report photos on the phone: compress to JPEG, metadata through the outbox, the file after it is accepted
**Date:** 2026-10-20 · **Status:** Proposed · **By:** Anuradha (issue #105, part 2 of #81; review: Manish, and Nikhil for the engine hook)

**Context.** The server side of photos has existed since #35 and #63: `report_photos` rows, `sync_report_photos`
(ADR-022 H7) and the private `report-photos` bucket, where Storage takes a file only at the exact path of a metadata
row its uploader made (ADR-013 R8). The phone had nothing to take, keep or send a photo. A photo must never block its
report, must work with no signal, and must not go out under another user's session on a shared phone (ADR-020).

**Decision.**
- P1. **Compress on the phone to a JPEG,** long side at most 1600 px, quality 0.7, with `expo-image-manipulator`. The
  picker takes images only, one at a time, with no cropping (`expo-image-picker`). So every stored photo is
  `image/jpeg` and `.jpg`, and a small photo is re-encoded, never enlarged. Over 10 MB after compressing is refused.
- P2. **Metadata first, file after.** A photo is an outbox record of entity `report_photos`, saved after its report so
  the report is sent first (ADR-016). Its `storage_path` is `<org>/<site>/<report>/<photo>.jpg`, lower case, built from
  the report's own org and site, as `report_photos_path_shape` requires. Before the report arrives the handler answers
  `retryable_error` / `missing_parent` and the outbox retries.
- P3. **An upload queue owned by Daily Reporting:** device migration 6, `report_photo_files`, one row per photo with
  its author, local file in the app's own folder (`Paths.document`), path, size, a state (`waiting`, `uploaded`,
  `refused`) and a backoff. It is additive and touches no other table.
- P4. **The sync engine calls a hook after each run** (`afterRun`, a generic option in Offline Sync's `engine.ts`), and
  the app passes Daily Reporting's uploader. The engine knows nothing about photos. The hook runs for the engine's user
  only, never while signed out, and its failures never reach the run's result. The uploader sends a photo only when its
  metadata is `synced`, reads the session once, refuses if it is not the author's, and sends that session's token (as
  the push does, ADR-020). An object that already exists is a replay and counts as uploaded. A 4xx other than 401, 408
  and 429 is terminal (`refused`); anything else retries with the outbox's backoff. A missing local file is `refused`.
- P5. **The limits are checked on the phone too:** ten photos a report and 10 MB each (ADR-013 R4). A photo may be added
  to a submitted or even a reviewed report (ADR-013 R8) and is never changed or removed.
- P6. **No caption yet** (`caption` is always null), and no way to remove an unsent photo.
- P7. **"On the server" only once the file itself is uploaded.** A synced record whose file still waits says "Photo
  waiting to upload" (ADR-009).

**Consequences.** A supervisor can take and queue photos with no signal, and a photo can never stop its report. Costs:
a photo's file is sent by a hook in Offline Sync's engine, so Nikhil owns that one option; the upload runs only when a
sync run runs (every minute, on reconnect and on foreground), so a photo can wait a minute after its metadata is
accepted; a refused photo stays on the phone with its file until someone clears it, since there is no removal yet; the
phone keeps the kept copy until the upload succeeds, so a phone that never reconnects holds up to ten 10 MB files per
report in its app folder; the 4xx rule treats an unknown refusal as final, so a wrongly refused photo is not retried;
the JPEG re-encode drops EXIF, which is intended but also loses the original's capture time; and the
`Paths.document` folder is not cleared when a user signs out, so a photo of user A that was never uploaded stays on
the phone until A signs in again (the queue row is A's, so B never sees or sends it).

---

## ADR-038 · Daily report headcount pre-filled from the day's attendance on the phone
**Date:** 2026-10-20 · **Status:** Proposed · **By:** Anuradha (issue #109, follow-up to #81 AC 2; review: Manish, because the reader is in Attendance's phone folder)

**Context.** ADR-036 D7 left the report's headcount typed until the phone recorded attendance. The
shape of an attendance entry on the phone is fixed by Attendance's handler (`sync_attendance_entries`,
ADR-033): `org_id`, `site_id`, `attendance_date`, `worker_id`, `status`, `overtime_hours`, `note`. So a
report can count the day's entries from the outbox now, and the count starts working the day the
phone's mark-all (ADR-034 D2, #79 PR 2) writes entries.

**Decision.**
- D1. **Attendance answers the count.** `readHeadcount(db, user, site, date)` lives in
  `apps/mobile/src/attendance/headcount.ts`, so only Attendance's code reads an entry's payload; the
  report screen calls it and never parses the record. It is read-only and additive, like ADR-034 D4's
  `listRecords`.
- D2. **On site means `present` or `half_day`**, counted once per worker by their newest entry.
  `absent` and `leave` are not counted. The half days are counted apart for the hint.
- D3. **Only the signed-in user's own entries** (ADR-020), through `listRecords`. An entry the server
  `rejected` was never stored and is not counted; a record without a text site, day and worker and
  one of the four statuses is skipped, as are another site and another day. The server stays the
  check on the rest of the payload.
- D4. **The count fills only a new report.** It is read once, when the form is first filled, never on
  the poll. A saved report (draft or submitted) keeps its own headcount, and a typed value is never
  overwritten. With no entry for the site and day the field stays empty, to be typed; with entries
  and nobody on site it starts at 0. A failed read leaves the field to be typed and never stops the
  report.
- D5. **The screen says where the number came from**: "From attendance on this phone: 14 on site
  (2 half day)", under the field, also beside a saved report so a difference shows. The field stays
  editable and every ADR-036 rule (limits, reason after submit) is unchanged.
- D6. **The scan stops at 3000** of the user's entry records for the site, newest first: about a month
  of a 100-worker site. An older day beyond that is typed.

**Consequences.** A supervisor who marked attendance on the phone opens the report with the headcount
already right, offline. Costs: until #79 PR 2 ships, no phone holds an entry, so in practice the field
is still typed; attendance recorded by another user or on another phone is not counted, and nor is the
server's copy; a count read when the report opened does not follow later attendance changes until the
screen is opened again; the outbox is never pruned, so the scan grows with the phone's history up to
its limit; and the "File a report" row in `FEATURES.md` stays unticked until mark-all runs on a phone
against the team project (#58).

---

## ADR-042 · A manager sends a daily report back with a reason; the author resubmits it with one
**Date:** 2026-10-20 · **Status:** Proposed · **By:** Anuradha (issue #114; amends ADR-013 R5; review: Manish, whose Attendance review this mirrors)

**Context.** A PRD P0 (CUJ-5) says a manager can approve **or reject** a daily report, with a comment.
ADR-013 R5 gave managers only `review_daily_report`, and said a manager who disagrees can only say so
in the review note. Attendance already sends a day back (ADR-030). The phone holds no server copy of
its reports (ADR-023 mirrors sites, materials and roster only), so it learns a report's state only from
a sync verdict.

**Decision.**
- D1. **A fourth status, `rejected`, shown as "Sent back"**, the word Attendance uses for a rejected day.
  The row keeps the latest decision in `reviewed_at`, `reviewed_by` and `review_note`, as a review does.
  A sent-back report always has a `review_note` (a constraint), and `daily_report_status` shows it.
- D2. **`send_back_daily_report(report_id, reason)`**, `SECURITY DEFINER`, `can_review_site`.
  - It refuses with one `42501`: no such report, no access, the caller's own report, or a draft. This is
    the same rule as `review_daily_report`, so nobody can probe for ids. A call with no signed-in user
    gets `28000`, as a review does.
  - The reason is required, trimmed, 1–1000 characters (`22023`).
  - A reviewed report is final (`55000`).
  - Sending back a report that is already sent back does nothing and keeps the first reason, so a
    retried call is harmless.
  - It never changes content: the guard trigger refuses a decision that does.
- D3. **`review_daily_report` refuses a sent-back report** (`42501`, as for a draft). It must be
  resubmitted first, so "reviewed" always means the manager saw the version they approved.
- D4. **Resubmitting is the author's ordinary update back to `submitted`.** The update policy and the
  column grants are unchanged.
  - It always needs a signed-in editor and an `edit_reason`, even when nothing else changed: the author
    may answer "the count was right".
  - It always writes a revision. Three new nullable columns on `daily_report_revisions`
    (`sent_back_reason`, `sent_back_by`, `sent_back_at`, all or none) name the send-back it answers, so
    every send-back stays in the history after the row moves on.
  - The first `submitted_at` is kept.
  - A sent-back report cannot go back to draft (`55000`).
- D5. **The guard trigger** allows a decision (`reviewed` or `rejected`) only from `submitted` (`55000`
  otherwise). A client still cannot set either status or any review column.
- D6. **Sync:** `sync_daily_reports` answers a push to a sent-back report that carries no edit reason
  with `conflict` / `sent_back`. A replay of the old submit, or a phone that has not heard, never
  resubmits it silently; without this the guard's `22023` would have been a terminal `rejected`. A push
  with a reason resubmits it, and a replay of that resubmit is `accepted` as before.
- D7. **Phone.** The verdict reads "A manager sent this report back…" and the report stays editable.
  A submitted report may now be sent again **unchanged** with a reason. The phone usually learns of a
  send-back from the web, not from a verdict, and on a report the server holds as submitted the same
  content is a replay that changes nothing. This drops the phone's `no_changes` refusal from #81.

**Consequences.** The P0's "reject, with a comment" is met on the server and the web, and every
send-back and answer is in the report's history. Costs:
- **The phone hears of a send-back late.** It finds out only when it next pushes that report. A
  supervisor sees it straight away on the web `/reports` list, but on the phone it needs a report pull,
  which is Offline Sync's (#49) to schedule.
- **Only the latest decision is on the row.** An earlier one is in the revisions and in `audit_log`.
- **A push that carries a reason can answer a later send-back.** This covers a stale queued edit, and a
  retried resubmit whose first answer was lost and which arrives after a second send-back. In both
  cases the report is resubmitted. The revision then names the newer send-back next to the older
  reason. A push with no reason never resubmits.
- **`/overview` (#113, ADR-041) has to learn the new status.** Whichever of the two PRs merges second
  updates it, or a sent-back report reads as "not filed" there.
## ADR-041 · The owner's overview: every site for one day, from published views only
**Date:** 2026-10-20 · **Status:** Proposed · **By:** Anuradha (issue #112, the dashboard half of the week 7–8 "Dashboard and attendance-day approval" line; review: Manish, who shares that line)

**Context.** A PRD P0 says an owner or project manager sees every site on one dashboard (since ADR-061 a project manager sees their assigned sites): who reported,
who did not, headcount, exceptions, estimated wages, low stock and safety alerts. `/dashboard` is only
the organisation list. Every figure but the wages is already in a published, `security_invoker` view:
`site_directory` (Sites, ADR-025), `daily_report_status` (Daily Reporting), `site_exceptions` and
`approved_attendance_days` (Attendance, ADR-032), `material_alerts` (Materials, ADR-015).

**Decision.**
- D1. **A new page, `/overview?org=&date=`**, linked from the organisation row on `/dashboard` for
  `owner` and `project_manager`. `/dashboard` stays the organisation picker. The link is presentation;
  RLS decides every row, so a supervisor who opens the URL sees only their sites and an accountant
  sees no site.
- D2. **Daily Reporting owns it** (`apps/web/src/lib/overview/`), and it reads only the five views above
  and `is_org_member`. This is Architecture rule 4 as written, so it is not a named exception like the
  data export (ADR-026). No table, view, function or migration is added, and nothing is written.
- D3. **Attendance's state comes from the published views only.** Sent back if `site_exceptions` has
  `day_rejected`, awaiting review if `day_awaiting_review`, approved if `approved_attendance_days` has
  a row for that site and date, otherwise not recorded. One day per site and date (ADR-021) makes these
  exclusive. The known gap is that an approved day with no entries leaves no row in
  `approved_attendance_days`, so it reads as *Not recorded*. Closing it needs a per-day status view
  published by Attendance, which is that module's decision.
- D4. **One day, in India time.** The date defaults to today in Asia/Kolkata (`istToday`, as
  `/attendance`); a malformed or impossible date falls back to it. Low stock is the balance now, since
  `material_alerts` has no date, and the page says so.
- D5. **Which sites are listed.** Every `active` site, plus a site in any other status that has a report,
  an attendance day or an exception that date. A quiet planned, paused, completed or archived site is
  not listed, and low stock alone does not list one.
- D6. **Order and summary.** A flagged report first, then no report, then no attendance, then anything
  to look at (a day awaiting review or sent back, an exception, low stock), then the rest; then site
  name and id. The summary counts "not filed" and "no attendance" over active sites only, and "waiting
  for a review" as unreviewed reports plus days awaiting review plus pending corrections.
- D7. **Estimated wages are left out.** A project manager may not read wage amounts (ADR-003,
  `can_view_wages`), and wage figures exist only for a calculated period (ADR-035), not for a day. An
  owner-only wages tile needs its own decision.
- D8. **Honest about gaps.** Each read has a cap and is ordered. A hit cap is said on the page, and a
  failed read shows only "could not be loaded", with no summary and no list, so a missing read never
  reads as "not filed" or "no attendance". The page says it shows only what has synced.

**Consequences.** An owner or project manager sees the day across every site on one page, and each
line links to where they act on it: the report, the attendance list for that site and day, the
materials page. `overview_reads_test.sql` pins what each of the five reads returns for every role and
another organisation. Costs: the zero-entry approved day in D3; the P0's estimated wages are not met
(D7); the page is read live on each visit, with no caching, which is five small queries; and it has
not been driven against a real Supabase project (#58).

## ADR-043 · The overview reads a sent-back report as filed, and fails on a row it cannot read
**Date:** 2026-10-21 · **Status:** Proposed · **By:** Anuradha (issue #116; amends ADR-041; review: Nikhil)

**Context.** ADR-042 (#115) added a fourth report status, `rejected` ("Sent back"), and said `/overview`
(ADR-041) had to learn it. It did not. `isOverviewReportRow` accepted only `submitted` and `reviewed`, and
`rows()` drops a row that fails its guard, so a site whose report was sent back read "Report not filed". The
database side was right: `daily_report_status` returns the row to every role that reads the page.

**Decision.**
- D1. **A sent-back report is a filed report.** Its line reads "Report sent back · N workers" and links to
  the report. It counts in "Reports filed" and never in "Reports not filed".
- D2. **It is not "Waiting for a review".** It waits on its author, not a manager. A new "Reports sent back"
  tile counts it, so the owner can chase it.
- D3. **Order.** A flagged sent-back report is first, as any flagged report is. Otherwise a sent-back report
  is "something to look at" (rank 3), after no report and no attendance.
- D4. **The page reads strictly.** If any row of the five reads fails its guard, the page shows "could not
  be loaded", as for a failed read (ADR-041 D8). A new status or exception kind can never again read as
  "not filed" or "no attendance". `strictRows` lives in `lib/overview/rows.ts`. The shared `rows()` stays
  as it is, because `/reports` and the Attendance pages use it and changing their behaviour is not this
  issue's concern.

**Consequences.** The overview tells the truth about a sent-back report, and section 4 of
`overview_reads_test.sql` pins the read the page relies on. Costs: a status the web does not yet know
now blanks the whole overview until the guard learns it. That is louder, but it is honest, where the
old way was a wrong number. `/reports` and the Attendance pages still drop rows silently through `rows()`.
They know every status today, but they would fail the same way on the next new one. The page has not
been driven against the team project (#58).

---

## ADR-044 · Identity publishes org_member_names(): names and roles for managers, as a function
**Date:** 2026-10-23 · **Status:** Proposed · **By:** Ishant (review: Manish; issue #78)

**Context.** Sites web needs to list the people of an organisation, to assign supervisors
and to show who assigned or removed someone. `profiles` is readable only by its own user
(ADR-006), so a manager cannot read a member's name, and a plain `security_invoker` view
would return only the caller's own row. Manish asked for names and roles only, with no
email or phone, for managers.

**Decision.**
- N1. `org_member_names(p_org_id)` returns `(user_id, full_name, role)` for every member of
  the organisation, all four roles. It is `SECURITY DEFINER`, `search_path = public`,
  revoked from `public, anon`, and checks the caller itself.
- N2. Callable by `owner` and `project_manager` (`can_manage_sites`), who assign people to
  sites. A supervisor or accountant gets the error, since nothing they do needs it.
- N3. No email, phone or auth data. A member with no profile row yet comes back with a null
  `full_name`, listed last, and the caller shows a placeholder.
- N4. An unknown organisation, a null id and another organisation's owner all get the same
  error (42501), so a caller cannot probe for organisation ids.
- N5. A function, not a view: a definer view would bypass `profiles` RLS for whoever can read
  it, and an invoker view would show only the caller. A function carries its own check.

**Consequences.** Sites web can list and pick people without widening `profiles`. Costs:
every manager of an organisation reads every member's name, which is the point; the call
runs one query per page load; and memberships cannot be deleted today, so every person with
assignment history is still listed. Removing a member (week 6) must decide how their name
stays on old assignment rows, and is a new decision.

## ADR-045 · Preflight: local checks and only the gates the changed files need
**Date:** 2026-10-27 · **Status:** Proposed · **By:** Manish (chore, no issue)

**Context.** Three costs repeat on every PR. A session reads all 45 ADRs to find the two it
needs. CI catches a forbidden file, a migration without a `FEATURES.md` change or a
`service_role` reference only after the push. And running every gate for a docs change, or
`pnpm test` for the whole repo after a one-app change, takes 90 seconds instead of 4.

**Decision.**
- P1. `docs/DECISIONS-INDEX.md` has one line per ADR (number, title, status, module). A reader
  reads the index, then only the ADRs the issue cites. `PLAYBOOK` A1 and `CLAUDE.md` say so.
- P2. `pnpm preflight` runs `scripts/preflight.sh` in Git Bash, like `test:db`. It refuses: being
  on `main`; a staged or branch-committed `supabase/config.toml`, `.env*` (not `.env.example`) or
  root working draft; a changed migration without `docs/FEATURES.md`; a new migration version
  that is not unique and newer than the newest on `origin/main`; `service_role` in a tracked file
  under `apps`, `packages` or `supabase`; an index that disagrees with `DECISIONS.md`.
- P3. Only after the rules pass, it runs the gates the diff needs: `--filter=web` for `apps/web`,
  `--filter=mobile` for `apps/mobile`, everything for `packages/**` or root config, `pnpm test:db`
  for a changed migration, only the named suites for a changed `*_test.sql`, `preflight.test.sh`
  for a change under `scripts/`, none for docs. It prints what ran and what it skipped.
- P4. `PREFLIGHT_NO_FEATURE_TICK=1` lets a migration through without a `FEATURES.md` change, with
  a warning. CI's scope guard still asks for it.

**Consequences.** Faster, narrower sessions and an earlier failure. Costs: the index is
hand-maintained, and the script checks only that each ADR has a line with the same status, not
that the module or title is right; two rules (the migration and `service_role` checks) mirror
CI's scope guard, so a change to one needs the other, and the branch, file and version rules
exist only here; `scripts/preflight.test.sh` is not yet part of `pnpm test` or CI. Preflight does not
replace `/review`, `/security-review`, `module-guard` or `doc-keeper`, which it says it skipped.

---

## ADR-046 · Sites web, part 2: assign and remove supervisors through the existing grants, names through org_member_names
**Date:** 2026-10-27 · **Status:** Proposed · **By:** Manish (issue #78, closes it; review: Ishant)

**Context.** ADR-034 shipped the site screens without assignment because a manager could not read a
member's name. Identity has since published `org_member_names()` (ADR-044), so the last part of #78 needs
no new database surface: the `site_assignments` grants, policies and triggers (ADR-007) already allow it.

**Decision.**
- A1. No new route. `/sites/[id]?org=` gains a Supervisors section: open assignments with Remove, an
  Assign form, and a History of closed rows. An archived site shows the history with no controls.
- A2. Writes use the existing grants only: `insert (org_id, site_id, user_id)` with no `.select()` (as
  ADR-034 W3), and `update (unassigned_at)` filtered on `id`, `site_id` and `org_id`. The client sends any
  non-null time; the trigger stamps the real time and caller. Nothing deletes a row.
- A3. Names come only from `org_member_names(p_org_id)`; the pages read no `memberships` or `profiles`.
  If it fails, rows show "Unknown member", a notice appears and the Assign form is hidden. A null name
  shows "Unnamed member".
- A4. The picker offers `supervisor` members with no open assignment on the site. That is presentation:
  the database allows any member (ADR-007), and an open row of any role is still listed and removable.
- A5. Remove has no confirm step. It closes a row; the person can be assigned again, and both rows stay in
  the history.
- A6. The page reads at most 200 rows: every open one first, then the most recently removed, with a
  notice at the cap. Dates are UTC.
- A7. Errors map by SQLSTATE to fixed codes: `42501` site_forbidden, `23505` already assigned, `55000`
  archived, `23503` not a member; 0 rows on a remove is `assign_not_allowed`; anything else is generic.

**Consequences.** Owners and project managers can put a supervisor on a site and take them off without
SQL, and see who did it. Costs: the site page now makes two more reads (names, assignments), including on
the archive confirm view; history older than 200 rows is not shown; two
managers assigning the same person at once get the "already assigned" message for the second; an error on
a button returns to the page with the choice reset; and the screen is covered by unit tests of the
actions and helpers and by the existing SQL suites, not run against a real Supabase project.

---

## ADR-047 · Materials on the phone: record a movement offline, and show an estimate beside the server balance
**Date:** 2026-10-27 · **Status:** Proposed · **By:** Nikhil (issue #82, phone half; review: Anuradha, Manish; builds on ADR-015 and ADR-023)

**Context.** The server side of materials has existed since #13 and #34: `material_transactions`,
`apply_material_transaction`, `sync_material_transactions` (ADR-015, ADR-017) and the `material_balances`
view, which the phone copies at each pull (ADR-023). A supervisor had no way to record stock from the
phone. ADR-015 fixes the rules: four kinds, only an adjustment may be negative and it needs a reason,
the unit is fixed, and negative stock warns and never refuses. The phone's copy of a balance is old
the moment it is pulled, and it cannot see another phone's entries.

**Decision.**
- M1. **A movement is one outbox record of entity `material_transactions`,** saved under the signed-in user
  (ADR-020) with a new id from `newRecordId()`. It is append-only: no edit, no delete. A mistake is a new
  adjustment. The payload is exactly what the handler reads: `material_id`, `kind`, `quantity`,
  `occurred_on`, and `reason` only when there is one.
- M2. **Quantities are integer thousandths on the phone,** parsed from the typed text by rule, never through
  a float: up to nine digits and three decimals (numeric(12,3)), zero refused for every kind, a minus only
  for an adjustment. The payload carries a decimal number, which the handler casts to numeric.
- M3. **The phone checks what the database checks, and the database stays the check.** A reason is needed for
  an adjustment and is at most 500 characters, counted as characters. The day is an Asia/Kolkata day
  (ADR-021 D10), today by default and never in the future (the server allows one day more). A material the
  user's own copy does not hold is refused: a supervisor cannot add one.
- M4. **The balance shown is an estimate and is called one.** Estimate = the server balance at the last pull
  plus this user's movements that the balance does not hold yet: `pending`, `syncing` and `failed`, and a
  `synced` one only until a pull has happened after it was accepted (`updated_at` later than `refreshed_at`).
  Refused and conflicting ones are never counted. The screen also shows the server balance and how old it
  is, and "N not sent yet".
- M5. **A synced entry counts until the next pull.** Without that, the estimate would fall back after a good
  sync (the entry is accepted, the old balance does not hold it yet) and then be right again at the next pull.
  The instant of a pull counts as holding it. This was the second of two options put to Anuradha on #82; she
  had not answered when this was written, and the rule is one line in `countsTowardEstimate`.
- M6. **Below zero and at or under the low-stock level are warnings.** "Below zero" and "Low stock" show on the
  material, and a usage or negative adjustment that would take the estimate below zero says so before the save.
  Neither stops it (ADR-015). The rule is the one in `material_alerts`.
- M7. **The status words are the same as everywhere:** "Saved on this phone, waiting to send", "Could not send
  yet. Will retry.", "On the server", and "Needs attention · <plain reason>" (ADR-009). "Submitted" is never
  said. Server reasons come from Offline Sync's table, so no raw text reaches the screen (ADR-029).
- M8. **The kind is chosen every time.** No default, so a wrong kind is never saved by a tap that skipped a step.
- M9. **Only this user's entries are read back,** through `listRecords` with the author (ADR-020), the newest
  2000 of them, and only for the site's materials. Another user on the phone sees none of it and none of it
  moves their estimate. A row that is not a movement is skipped.

**Consequences.** A supervisor can record stock at a site with no signal, see what they did, and see which
entries have reached the server. Costs: the estimate leaves out other supervisors' and other phones' entries and
anything older than the 2000 newest of this user's records, so it can be wrong in either direction and says so;
a movement whose pull never comes (a phone that stays offline) keeps counting, which is right until the server
says otherwise; M5 compares two timestamps from the phone's clock, so a pull that was already fetching when
the verdict arrived can briefly count an entry twice or not at all; a second `opening` entry for a material is only refused by the server, since the phone cannot
know; there is no way to remove an unsent entry yet; and the sites list is a third near-copy of the same screen
(Attendance, Daily report), to be shared in a later PR.

---

## ADR-048 · Attendance on the phone, PR 2: the day register, offline, with the approved day learned from the server's answer
**Date:** 2026-10-27 · **Status:** Proposed · **By:** Manish (issue #79, PR 2; review: Nikhil)

**Context.** PR 1 (ADR-034) does check in and check out. #79 also asks for mark everyone present, per-worker
exceptions, an approved day that is read-only, and a late edit shown as needs attention, all offline. The phone
has the roster by date (ADR-023) but no mirror of approved days, and a mirror is Offline Sync's module.

**Decision.**
- D1. **Mark-all** writes records on the phone, as ADR-021 says: one `attendance_days` record (reused if one is
  already queued for the site and date) and one `attendance_entries` record per rostered worker with no entry on
  this phone, status `present`, overtime 0, no note. The day is queued first so the server hears of it first. It
  never touches a worker who already has an entry, so an exception is not overwritten, and it can be tapped again
  after an interruption. It is not one transaction (the outbox runs its own per save, and they do not nest); a
  repeat tap finishes the job. ADR-034 D2 said one transaction; this is the corrected form.
- D2. **No approved-days mirror in this PR.** The phone learns a day is approved from the server's answer: an
  entry that came back `conflict` / `locked`, or a correction the server accepted (it takes one only on an
  approved day). From then the day is read-only on this phone: no mark-all, no edit, and each worker offers
  "Propose correction". A phone that never heard cannot know, and its edit comes back `locked`, shown as needs
  attention. A mirror of `approved_attendance_days` (ADR-032) is a follow-up for Offline Sync.
- D3. **Exceptions** are one record per worker and day: status (present, absent, half day, leave), overtime
  0 to 8 hours with up to two decimals and only on a present or half day, and a note of up to 500 characters,
  checked on the phone with the table's limits and refused before saving. An edit keeps its record id, so it
  re-queues the same row. The server stays the boundary.
- D4. **Corrections** are `attendance_corrections` records with the new values and a mandatory reason of 1 to
  500 characters; the old values are never sent (the server stamps them). One proposal not yet on the server, or
  refused, is saved again under its own id; one the server holds gets a new id. A change that changes nothing is
  refused on the phone only when the entry is known to be on the server.
- D5. **Words.** An entry says "Saved on this phone, waiting to send" until the server accepts it, then "On the
  server". `conflict` and `rejected` are "Needs attention" with a plain reason; an unknown code is never printed.
- D6. **Days.** Today in Asia/Kolkata, and back up to 7 days, which is as far as the roster mirror reaches.
- D7. **No server change.** No migration, policy or handler; no change to Offline Sync's files.

**Consequences.** A supervisor can mark a site present in one tap with no signal, change a worker, and propose a
correction. Costs: the approved day is known only after a `locked` answer, so a phone can save an edit the server
refuses; a worker added to the roster after the last pull is missing until the next pull; a locked entry shows
the values the phone tried to save, with the status line saying they were not applied; up to a few hundred outbox
rows per mark-all; and the screens are covered by store and unit tests, not run on a device or against a real
Supabase project.

---

## ADR-049 · The phone holds a mirror of approved attendance days, paged by an entry id the view now publishes
**Date:** 2026-10-28 · **Status:** Proposed · **By:** Manish (issue #127, last criterion of #79; review: Nikhil, whose files the pull is)

**Context.** ADR-048 D2 left the phone with no mirror of approved days: it learns a day is approved only when
the server answers `locked` to an edit or accepts a correction, so a phone that never heard can save an edit
the server will refuse. ADR-032 D2 publishes `approved_attendance_days`, but it has no single-column key and
ADR-023 pages every source by one key.

**Decision.**
- M1. **Attendance appends `entry_id`** (`attendance_entries.id`) as the last column of the view, with
  `create or replace view` (ADR-032 D2 allows an append). Same rows, same RLS, `security_invoker` kept. A
  separate Attendance migration lands first and is pushed before the phone reads it. Rejected: a composite
  cursor in `MirrorSource.fetchPage`, which changes Offline Sync's interface, and a second narrower view.
- M2. **One row per entry,** because the view gives nothing else and the phone can then show the approved
  values read-only and apply ADR-048 D4's "known to be on the server".
- M3. **Window:** today and the last 7 days in Asia/Kolkata, the same constant as the roster
  (`ROSTER_LOOKBACK_DAYS`) and ADR-048 D6, filtered on `work_date`.
- M4. **Device migration 7, `mirror_approved_days`:** `entry_id`, `site_id`, `worker_id`, `work_date`,
  `status`, overtime in integer hundredths (exact for `numeric(4,2)`), `approved_at`, indexed on
  `(site_id, work_date)`. Refilled in the pull's one transaction, with the rows of sites the phone holds only,
  removed on sign-out, read only when `mirror_state` says the mirror is the user's. A value the phone cannot
  read fails the pull; it never becomes 0.
- M5. **The register is locked** when the mirror holds an approved row for the site and date, or when the
  outbox says so as before. A worker with no local entry shows the server's approved status. The ADR-048 D2
  answer from the server stays for a phone that has not pulled.
- M6. **The mirror never lifts a lock the outbox inferred.** A day that is rejected after approval is not
  handled here (ADR-030 was not read for this decision); the phone then stays read-only for that day until
  its records are replaced. Chosen as the safe side.
- M7. **An approved day with no entries has no row,** so such a day is still learned from the server's answer.

**Consequences.** An approved day is read-only on the phone before the first edit, and "Propose correction"
is offered up front. Costs: the copy is at most about 5 minutes old online and as old as the last pull
offline, so a phone that pulled before the approval still depends on the `locked` answer; every refresh
downloads the window again (about 2,400 rows for a supervisor with 3 sites of 100 workers); the view is read
through RLS on every page; a day reopened after approval can stay locked on a phone (M6); an approved day
with no entries is invisible (M7); and the screens are covered by store and unit tests, not run on a device
or against the team project (#58).

---

## ADR-050 · The phone's role gate: supervisors and project managers capture, owners and accountants go to the web
**Date:** 2026-11-06 · **Status:** Accepted (Ishant, 7 Nov 2026) · **By:** Manish (pilot polish, branch `feat/mobile-pilot-polish`). Identity owns the rule; Ishant confirmed it on 7 Nov. Nikhil and Anuradha review it too.

**Context.** The phone is the capture app. An owner or accountant has no site capture job, so the phone sent them into
screens they could not use. The role already sits in the user's own `memberships` rows, which RLS lets them read.
Offline, the phone cannot ask the server.

**Decision.**
- R1. A supervisor or project manager membership gets the capture app. Only owner or accountant memberships get a
  screen that says "Use alarsio.com". No membership gets a screen that asks for an invite link (`captureAccessFor`).
- R2. The role is one `select` on `memberships` through the user's own session, the same read the web layout makes.
  No view or function is added. Rejected: a published Identity view, since RLS already returns only the caller's rows.
- R3. The answer is cached per user (`alarsio-access:<userId>`) and cleared on sign-out. Offline with no cache, the
  user gets the capture app. Capture is never blocked (CLAUDE.md rule 6).
- R4. The gate chooses a screen. It is not authority: RLS and `sync_push` still refuse any record the user may not make.

**Consequences.** Owners and accountants get a clear route to the web and no outbox to fill. Costs: with no signal and
no cache, an owner or accountant sees the capture app and can save a record the server will refuse; a removed
supervisor keeps the capture app until the next online check; and the phone reads Identity's `memberships` table
directly, which `ARCHITECTURE.md` does not name. If Identity wants a view later, the phone's answer does not change.

**Update 21 Dec 2026 (R1 changed for project managers).** On the phone, a project manager only views; only the assigned
supervisor records. `can_record_on_site` allows only a supervisor, so a project manager's phone records were all refused.
A project manager now gets the same read-only shell as an owner (Home with Today across their sites, and More), with every
capture screen hidden. The server rule is unchanged. Known limits: a project manager who is also a supervisor in another
company keeps the capture app; a cached `capture` answer lasts until the next online check.

---

## ADR-051 · The phone holds its author's report statuses, so a send-back reaches the supervisor
**Date:** 2026-11-12 · **Status:** Proposed · **By:** Ishant under the deadline override (issue #136, for #137; owner: Nikhil, whose files the pull is)

**Context.** ADR-042 lets a manager send a daily report back with a note, but the phone learns of it only when it
next pushes that report (a `conflict` / `sent_back` answer), and there is no report pull (#49). A supervisor who
filed and walked away never sees the note, so S11 cannot pass. Daily Reporting already publishes
`daily_report_status` (ADR-025, ADR-042) with `status` and `review_note`, under RLS.

**Decision.**
- R1. **A fifth pull source, `report_status`,** reading `daily_report_status` (never `daily_reports`: ARCHITECTURE rule 4)
  with only `id, site_id, report_date, status, review_note, reviewed_at`, paged by `id` like every source (ADR-023).
- R2. **The author's own rows only:** `.eq('author_id', <signed-in user>)`. RLS would also show a project manager other
  people's reports, which the phone has no use for. The view never contains drafts.
- R3. **Window:** today and the last 14 days in Asia/Kolkata (`REPORT_LOOKBACK_DAYS`), filtered on `report_date`.
  Longer than the roster's 7 days, because a report is often reviewed days after it is filed.
- R4. **Device migration 8, `mirror_report_status`,** indexed on `(site_id, report_date)`, refilled in the pull's one
  transaction with only the rows of sites the phone holds, emptied on sign-out, read only when `mirror_state` says the
  mirror is the user's (`readReportStatus`). A row the phone cannot read fails the pull; a blank note is stored as null.
- R5. **No count in `PullResult` or `MirrorSummary`:** the sync panel does not show it, and adding it would change
  every shape that lists the mirrors.

**Consequences.** #137 can show "Sent back: <note>" from the phone's copy, offline, without waiting for the next push.
Costs: the copy is as old as the last pull (about 5 minutes online); a report more than 14 days old is read on the
web only; every pull downloads up to about 15 rows per site; and it is covered by store and source tests, not yet run on
a device or against the team project (#58).

---

## ADR-052 · Staff usage: a database allowlist, two definer functions, counts only
**Date:** 2026-11-15 · **Status:** Proposed · **By:** Manish under the deadline override (owner: Anuradha, Audit, Retention & Guards; marked for the owner to confirm)

**Context.** We need to see, in one place, how each customer organisation uses Alarsio (design-partner evidence, support). Until now that was a hand-run SQL file. Every table is protected by RLS that shows a user only their own organisation, and the published views are `security_invoker`, so no signed-in user can see all organisations, by design. The page must not need a new role (ADR-003), the service-role key (rule 2) or a change to any existing policy.

**Decision.**
- S1. **`public.staff_members(user_id, added_at, added_by)`** is an allowlist. RLS is on with no policy, and `anon`, `authenticated` and `public` have no privilege on it, so nobody can read or write it through the API. Rows are added by hand in the Supabase SQL editor; no application code writes it. `user_id` references `auth.users` with `on delete cascade`.
- S2. **`is_staff()`** (`SECURITY DEFINER`, `search_path = public`, `stable`) answers only about the caller: `auth.uid()` is in `staff_members`. `anon` and `public` cannot execute it.
- S3. **`staff_org_usage()`** (`SECURITY DEFINER`, same settings) raises `42501` unless `is_staff()`, then returns one row per organisation, counts and dates only: members by role, active users in 28 days, sites, workers, attendance marks, daily reports, material entries, site check-ins, last record, last sign-in, and records for the last four weeks (weeks start Monday, Asia/Kolkata). No worker name, email, phone or coordinate is returned. `anon` and `public` cannot execute it.
- S4. **Access is decided in the database.** The page `/staff/usage` calls the function as the signed-in user; on `42501` it calls `notFound()`, so a non-staff account sees the same 404 as any unknown address. The page is in `SIGNED_IN_ONLY` and is linked from no menu. It is a convenience: the function is the boundary.
- S5. **A named exception to ARCHITECTURE rule 4**, like the data export (ADR-026). The function reads `organizations`, `memberships`, `sites`, `workers`, `attendance_entries`, `daily_reports`, `material_transactions` and `site_visits` and `auth.users.last_sign_in_at` directly, because a published view cannot show one user every organisation. It is read-only, staff-only and counts-only, and it lives in Audit, Retention & Guards.
- S6. **`staff_members` is exempt from two guards:** `audit_coverage_test.sql` (ADR-024; it has no uuid `id` and no organisation for `write_audit`) and `EXPORT_EXEMPT` in `lib/export/tables.ts` (ADR-026; it is organisation-free and closed to every client).
- S7. **No new role.** `app_role` stays four values. Staff is not an organisation role: it is a person on our team, held outside every organisation.

**Consequences.** One page for design-partner evidence, with no service key and no policy change. Costs: a staff user is made by hand in SQL, with no screen to add or remove one; a staff read of another organisation's counts is not written to `audit_log` (that table is per organisation); counts include archived sites and anonymised workers; the function scans four record tables on each load, which is fine at pilot scale and must be revisited past a few hundred thousand rows; the page is covered by function and data-shaping tests, not yet by a run against the team project.

---

## ADR-053 · The phone holds a mirror of the last two months of attendance entries, for a worker's month screen
**Date:** 2026-11-19 · **Status:** Proposed · **By:** Nikhil (issue #234, PR 2; the view is Manish's PR 1, review: Manish, whose screens these are)

**Context.** A supervisor wants one worker's whole month on the phone: each day's mark, a summary, and a way to mark
a day, with no signal. ADR-049's mirror holds approved days for one week only, and says nothing of open days. The
register also cannot know that a day older than that week is approved (ADR-049 M7).

**Decision.**
- W1. **Attendance publishes `attendance_month_entries`** (PR 1, Manish): one row per entry on the sites the user
  sees, with `entry_id`, `site_id`, `worker_id`, `work_date`, `status`, `overtime_hours` and `day_status`
  (`open`, `approved`, `rejected`). Same RLS and `security_invoker` as ADR-032. The phone reads only the view
  (ARCHITECTURE rule 4), as the sixth pull mirror, paged by `entry_id`.
- W2. **Window:** the current and the previous month in Asia/Kolkata, filtered on `work_date`. An older month is
  "not on this phone": the screen says to open it on the web, and never shows an empty month as if it were fact.
- W3. **Device migration 9, `mirror_month_entries`:** the view's columns with overtime in integer hundredths,
  indexed on `(site_id, worker_id, work_date)` and `(site_id, work_date)`. Refilled in the pull's one
  transaction for sites the phone holds, removed on sign-out, read only when `mirror_state` says it is the user's
  (ADR-023). A value the phone cannot read is never turned into 0 (see W8 for what the pull does then).
- W4. **The register is also locked** when the month mirror says the day is `approved`, from any worker's entry
  that day. This closes ADR-049 M7 for any day that has an entry and is inside the window. No row means
  "not known", never "open".
- W5. **The month screen reads the mirror with the outbox laid over it.** A mark saved on the phone wins, with its
  sync state shown, until it is synced and a pull taken after that holds the day: then the pull wins, as it may
  carry a change made elsewhere. Marks are saved through the register's `saveMark`, so the roster, lock and outbox rules are
  the register's, not a second copy. An approved day is read-only there; its change is a correction in the day
  register. A pending correction is not shown in the month view until the next pull.
- W6. **The summary follows the server's rule.** present 1 day, half day 0.5, leave and absent 0 (as
  `wage_compute_days`); overtime summed in hundredths. A day with no entry is "not marked", never absent: nobody
  has said the worker was away.
- W7. **A date can be marked only if some assignment of the worker covers it** (both ends count, ADR-021 D10) and
  it is not after tomorrow. The workers listed are those the roster mirror holds, so a worker who left more than
  about a week ago is not listed.
- W8. **The month fetch cannot block the other mirrors** (amends ADR-023's all-or-nothing pull for this one
  source). If the month view is missing, fails, or has a row the phone cannot read, the pull still replaces
  sites, materials, roster, approved days and reports, and keeps the old month rows, but only this user's, and
  only for sites the phone still holds; for another user it keeps none. The result says `monthStale`. **Device
  migration 10** adds `mirror_state.month_refreshed_at`, the time the month rows were last replaced, and W5's
  "a pull taken after that" means that time, not the pull's. So a kept, older month never overwrites a mark that
  synced since. A changed session still fails the whole pull.

**Consequences.** One worker's month, offline, with the same save path as the register. Costs: until PR 1's
view is deployed, a phone has no month rows and the screen shows nothing for a month (the other mirrors still
refresh); after a failed month fetch the day locks and marks can be as old as the last good pull, and nothing on
the screen says so yet; every refresh downloads two months of entries
(about 6,000 rows for 3 sites of 100 workers); an approved day with no entries is still invisible (W4); a day
reopened after approval can stay locked on a phone (ADR-049 M6); the view has no `note`, so a day changed from
the month screen keeps the note of a mark saved on this phone, but a note held only by the server can be
replaced by a blank one (open question for Manish: add `note` to the view);
and the screens are covered by store and unit tests, not run on a device or against the team project (#58).

---

## Template — copy this for a new decision

The reviewer's approval of the PR that adds an ADR is its acceptance: the author sets
`Accepted` before merge (#91). An ADR merged under the deadline override in `CLAUDE.md`
stays `Proposed` until its module owner has reviewed it.

```
## ADR-00N · Short title
**Date:** YYYY-MM-DD · **Status:** Proposed | Accepted | Superseded by ADR-00M · **By:** name

**Context.** What situation forced a choice?

**Decision.** What we chose, in one or two sentences.

**Consequences.** What this makes easy, and what it makes hard. Be honest about
the cost — a decision with no downside is usually a decision not yet understood.
```

## ADR-054 · Worker advances: an append-only ledger, written through one function, readable by owner, accountant and the site's supervisor
**Date:** 2026-11-27 · **Status:** Proposed · **By:** Nikhil (spec #239, option A of #237, PR 1 of Phase 2; review: Manish for wages and the roster)

**Context.** A supervisor's paper book records money paid to a worker before pay day. No MVP module records it, and
Wage Summaries only computes pay from approved attendance (ADR-035). #239 proposes a small module for it. SECURITY.md
says a supervisor cannot read wage amounts, and `worker_effective_rates` is not readable by one. ADR-050 sends owners
and accountants to the web, so the phone is for supervisors, who hand the money over.

**Decision.**
- A1. **Table `worker_advances`**, append-only (rule 5): `block_worker_advance_mutation` refuses update, delete and
  truncate, even for the table owner. Whole paise in a `bigint`, above 0 and at most 10 lakh rupees. Audit attached.
- A2. **A mistake is a reversal row** with `reverses_id` set. It repeats the whole amount, names the same worker and
  site (a composite foreign key), keeps the advance's day (`paid_on`), cannot itself be reversed, and an advance is
  reversed once (a unique key). `apply_worker_advance` refuses a reversal on another day (`23514`).
- A3. **Only `apply_worker_advance` writes** (`SECURITY DEFINER`, same shape as `apply_material_transaction`). No client
  has an insert grant. `sync_worker_advances` is a thin handler over it, and `worker_advances` joins sync_push's list.
- A4. **Who:** `can_view_wages(org)` (owner, accountant) reads and records for the whole organisation. A supervisor
  (`can_record_on_site(site)`) reads and records for the sites they are assigned to, and only while the site is not
  archived. A project manager does neither. An advance is money handed over, not a rate or pay, so this is the one
  place a supervisor reads an amount; SECURITY.md says so. A worker not on that site, another organisation's worker
  and any other role all get the same 42501.
- A5. **Rules at write time:** a date is at most tomorrow in India (as ADR-017), and a new advance needs the worker
  on the site's roster on that date (ADR-021 D10, read through `worker_roster`). A reversal needs no roster check.
- A6. **A replay** of the author's own record is answered "done" before any permission check. The same id with other
  content is a conflict (23505, `conflict / duplicate`).
- A7. **View `worker_advance_totals`** (`security_invoker`): per worker and month, advances minus reversals.

**Consequence.** The phone screen of #239 (PR 2) can be built for the supervisor. It shows no rate and no pay: the
balance line that needs `worker_effective_rates` stays with the owner and accountant on the web. Decided by Nikhil on
2026-11-27 over the web-only option; Manish (wages and roster) to confirm in review.

## ADR-055 · A new worker gets the next code automatically: a trigger fills `W001`, `W002`, …
**Date:** 2026-11-28 · **Status:** Proposed · **By:** Manish (bug triage 2026-11; amends ADR-011 W4; owner: Manish, to confirm in review)

**Context.** ADR-011 W4 made the worker code required and typed by the contractor. In practice people invent codes, mistype them and hit `worker_code_taken`, and the register has no pattern. The code still cannot change after creation.

**Decision.**
- C1. **Trigger `workers_set_code`** (BEFORE INSERT on `workers`) fills `code` only when it is null: `W` + at least 3 digits, one more than the highest `W<number>` in that organisation (`W001`, `W002`, … `W1000`). Other codes (`MASON1`, an imported `W-001`) are ignored. Case does not matter when counting.
- C2. **A typed code is kept.** Import still takes codes from the file and stays keyed on the code. A blank code is not "no code": the table check still refuses it, so `import_workers` still rejects a blank cell. An import row with no `code` key at all now creates an auto-coded worker.
- C3. **Race-free:** a per-organisation advisory lock makes two simultaneous inserts take different numbers. The unique index on `(org_id, lower(code))` stays the last guard.
- C4. **Security invoker.** It reads `workers` as the caller. Only the owner and project manager can insert, and they can read the whole roster. No new column, table, role, grant or policy.
- C5. **Web:** the Add worker form has no code field, and `addWorker` sends none.

**Consequence.** No more typed codes or `worker_code_taken` from the form. The list still sorts the code as text (`W10` before `W2`); that is a separate fix. Another open PR may also take ADR-055: renumber at merge.

## ADR-056 · A worker needs a phone: required in the forms and for a new import row, not by a table check
**Date:** 2026-11-28 · **Status:** Proposed · **By:** Manish (bug triage 2026-11; amends ADR-011 W5; owner: Manish, to confirm in review)

**Context.** ADR-011 W5 made the phone optional. A contractor needs it to reach a worker, and the accountant reads it to pay them. `workers.phone` must stay nullable: `anonymize_worker` sets it to null, and old workers have none. A table check would also break 15 other SQL suites that insert workers without a phone.

**Decision.**
- P1. **The Add worker and Edit worker forms require a phone** (same format check as before). `workerFields` refuses a blank one, so both actions refuse it.
- P2. **`import_workers` rejects a row that would create a worker with no phone** (`phone_required`), including a row with no code key. A row for an existing worker is unchanged: a blank phone keeps the stored one (W12), and an anonymized worker is skipped.
- P3. **No table check, no backfill.** Old workers with no phone keep working. The worker list shows "Missing" for an active one, and the edit form asks for the phone the next time someone saves it.
- P4. **Not enforced against a direct SQL insert.** The only writers are the web action and `import_workers`. If a third writer appears, add a `NOT VALID` check `phone is not null or anonymized_at is not null` then.

**Consequence.** Import files for new workers need a Phone column. The pre-existing import tests now give new rows a phone. ADR-055 (auto worker code, #261) is a separate change.

---

## ADR-057 · The phone mirrors its author's report text, so a web edit or another device shows
**Date:** 2026-11-28 · **Status:** Proposed · **By:** Manish (issue #267, bug triage 5b; amends ADR-051; owners: Anuradha for the view, Nikhil for the pull; to confirm in review)

**Context.** ADR-051 mirrors only the status of the author's reports. The phone shows its own outbox, so a report edited on the web, or filed on another device or before a reinstall, is invisible. The form fills once. A second save for the same site and day ends as `conflict` / `duplicate`.

**Decision.**
- C1. **`daily_report_status` publishes `work_done` and `next_day_plan`**, last in the view (PR 1). It already has `headcount`, `blockers`, `serious_blocker` and `safety_incident`. It never shows `edit_reason` (ADR-013 R6). RLS is unchanged, so no one reads a row they could not already read.
- C2. **The `report_status` pull source reads those columns** into `mirror_report_status` (PR 2, device migration). It stays the author's own rows, the same 14 days, paged by `id`. A bad value fails the whole pull (ADR-023). A row with null content means "content not known", never an empty report.
- C3. **The outbox wins.** If the phone holds a record for the site and day, the screen shows it. The mirror is used only when the outbox has none.
- C4. **A mirror-only report is saved under the server's id**, so `sync_daily_reports` updates it in place (ADR-022 H4) and never answers `duplicate`. `submitted` needs a reason, `rejected` can be resubmitted with one, `reviewed` is read-only (ADR-013, ADR-042).
- C5. **The form refills after a pull only while it is untouched.** A pull never overwrites unsaved typing.

**Consequences.** A web edit shows on the phone after the next pull (about 5 minutes, or at once on pull-to-refresh, #266). Costs: up to about 8 KB per report, 15 days per site, on every pull (full refresh, ADR-023). Not covered: a draft from another device (the view holds none), another author's report for the same site and day, and a phone that never pulled before saving, which can still end as `duplicate`. PR 1 changes the view only; the phone reads nothing new until PR 2, and PR 2 must go out after PR 1 is on the server.


## ADR-058 · Site cash book: an append-only ledger of cash in and out, written through one function
**Date:** 2026-11-28 · **Status:** Proposed · **By:** Nikhil (spec #258, PR 1 of Phase 4 of #234; recommendations taken as the spec's own, to confirm in review)

**Context.** A supervisor's paper book also tracks the cash box at a site: money received, money spent. Nothing in the MVP records it. #258 asks for a small module like advances (ADR-054), proposed and not a tenth module until the team agrees.

**Decision.**
- K1. **Table `cash_entries`**, append-only (rule 5): `block_cash_entry_mutation` refuses update, delete and truncate, even for the table owner. Whole paise in a `bigint`, above 0 and at most 10 lakh rupees. Audit attached.
- K2. **The direction comes from the category**, never a column: `received` is cash in; `wages`, `material`, `transport`, `food` and `other` are cash out. The list is fixed by a check.
- K3. **A mistake is a reversal row** with `reverses_id`. A composite foreign key makes it repeat the entry's site, day, category and amount, so a month nets out exactly. A reversal cannot itself be reversed, and an entry is reversed once (a unique key).
- K4. **Only `apply_cash_entry` writes** (`SECURITY DEFINER`, same shape as `apply_worker_advance`). No client has an insert grant. `sync_cash_entries` is a thin `SECURITY INVOKER` handler over it, and `cash_entries` joins sync_push's list.
- K5. **Who:** `can_view_wages(org)` (owner, accountant) reads and records for the whole organisation. A supervisor (`can_record_on_site(site)`) does so for their assigned sites. A project manager does neither. A missing site, another organisation's and any other role all get the same 42501.
- K6. **Rules at write time:** a date is at most tomorrow in India (as ADR-017); an archived site takes no entry (`55000`, so `rejected / invalid_state`); a reversal of an entry at another site, with another amount, category or day, or one already reversed, is refused. A replay of the author's own record is answered "done" first.
- K7. **View `cash_book_totals`** (`security_invoker`): per site and month, cash in, cash out and advances paid, each net of reversals. Advances are read through `worker_advance_lines`, never the ledger (rule 4). The box balance is in minus out minus advances, and is never stored.

**Consequences.** The phone screen (PR 2) can be built for the supervisor. An advance counts as cash out automatically, so nobody types it twice. Not here: an opening balance, bank or UPI, receipts, approval of spending, export screens, WhatsApp. The export lists `cash_entries` in paise. PR 2 must not merge before this one is on the server, and neither merges until the team agrees to a tenth module.

## ADR-059 · Team page: change a role, resend an invite, and never lose the last owner
**Date:** 2026-11-28 · **Status:** Proposed · **By:** Manish (bug triage 2; BUG-03; amends ADR-019 I6 and ADR-006; owner: Manish, to confirm in review)

**Context.** The Team page could invite and revoke, nothing more. An owner could not change a role or resend a link (a second invite for the same email was blocked for 72 hours). "Already a member" and "an invite is open" both came back as `23505`, so the owner could not tell them apart. `accept_invite()` kept an existing member's old role and used up the invite, with no word to anyone (BUG-03). ADR-006 left a last-owner guard out of week 1.

**Decision.**
- G1. **A guard trigger on `memberships`** refuses (`PT422`) any update or delete that would leave an organisation with no owner. It covers every writer, including `accept_invite()`. It also fires on delete, ready for the later removal decision (G6). An advisory lock makes two owners demoting each other at once take turns.
- G2. **`change_member_role(org, user, role)`**, owner only, `SECURITY DEFINER`. A non-owner, an unknown organisation and another organisation's owner all get `42501`. The existing `update (role)` grant and owner-only update policy are unchanged.
- G3. **`resend_invite(invite)`**, owner only. Only a hash of the token is stored, so it revokes the invite and makes a new one for the same email and role, with a new 72-hour link. If the new invite is refused, the revoke rolls back. An accepted invite cannot be resent.
- G4. **`create_invite()`** raises `PT409` for an existing member. An open invite stays `23505`.
- G5. **BUG-03: `accept_invite()` applies the invited role to an existing member** (the recommended option in `qa-audit/BUG-REGISTER.md`). I6 ("keeps their role") is replaced. The invite is used up. If it would demote the only owner, G1 refuses, the call rolls back and the invite stays unused.
- G6. **Removing a member is not in this decision.** `site_assignments` holds a restrict foreign key to `memberships`, and no role has a delete grant (ADR-044). It needs its own ADR (ADR-060).

**Consequences.** An owner can fix a wrong role in one click and resend a lost link. Cost: ADR-019 I1 means the link, not the email, decides who joins, so a forwarded link for a higher role now also promotes an existing member, and an existing owner who opens a lower-role link is demoted unless they are the last owner. Revoking stays the protection. The new link replaces the old one, so a resend breaks any copy already shared.

## ADR-060 · Removing a member: a real delete, with assignments closed and no foreign key to memberships
**Date:** 2026-11-28 · **Status:** Proposed · **By:** Manish (finishes ADR-059 G6; amends ADR-007 (the assignee is a member) and ADR-006; owner to confirm in review: Manish for Identity and the Sites part)

**Context.** An owner could not remove a member. `site_assignments` holds a restrict foreign key to `memberships`, and assignment rows are never deleted (ADR-007), so a member who was ever assigned to a site could never be deleted. Only Identity's own code reads `memberships` (seven predicates, one policy, `org_member_names`, `create_invite`, `accept_invite`, `staff_usage`), so a soft "removed" flag would need every one of them changed, and one missed reader would leave a removed person with access.

**Decision.**
- R1. **`remove_member(org, user)`**, owner only, `SECURITY DEFINER`. It deletes the `memberships` row, so every predicate fails at once. A non-owner, an unknown organisation and another organisation's owner get `42501`. Removing yourself, a non-member or a missing id gets `22023`. No signed-in user gets `28000`. The last-owner guard (ADR-059 G1) still covers every delete. No delete grant or policy is added for clients.
- R2. **`site_assignments` stops pointing at `memberships`.** The foreign key is dropped and a foreign key from `user_id` to `auth.users(id)` is added, so history rows stay valid. An AFTER INSERT trigger keeps the ADR-007 rule: the user must be a member when the assignment is made, and it raises `23503`, the code the Sites pages already map. It runs after the policy check, as the foreign key did.
- R3. **A delete on `memberships` closes the person's open assignments** in the same transaction (an AFTER DELETE trigger on `memberships` whose function Sites owns and which writes only `site_assignments`, the same pattern as Audit's trigger on other modules' tables). The existing stamp trigger records the owner who removed them. Without this, inviting the person again would bring their old site access back. History rows are never deleted. The trigger needs a signed-in caller, which `remove_member` always has.
- R4. **No change to `accept_invite()`.** A removed person who is invited again gets a fresh membership row and no old assignments.

**Consequences.** Access ends at once and by construction, with no reader to forget. Costs: the foreign key from assignments to a member is now a check at insert time, not a guarantee for later (clients can only update `unassigned_at`, so `user_id` and `org_id` never change); a removed person's old assignment rows show "Unknown member" in the site history (ADR-046 A3), because `org_member_names` lists current members only; their reports, attendance and audit rows stay, with their user id. A phone that still holds their queued records has them refused by replay-before-permission (ADR-022, ADR-033). The Team page asks for a second click before it removes anyone.

## ADR-061 · Project managers and accountants see only the sites they are assigned to
**Date:** 2026-11-29 · **Status:** Proposed · **By:** Manish (amends ADR-007 (who reads a site), ADR-028 S3, ADR-041 and ADR-054; owner to confirm in review: Manish for Identity and Sites)

**Context.** Only a supervisor was limited to assigned sites. A project manager read, edited, archived and reviewed every site of the organisation, and an accountant's advances and cash reached every site through `can_view_wages`. A contractor with two project managers on different sites could not keep one out of the other's sites.

**Decision.**
- P1. **`has_site_access(site)`**: the owner reads every site of the organisation. A project manager, supervisor or accountant needs an open `site_assignments` row on it.
- P2. **New `can_manage_site(site)`**: the owner, or a project manager assigned to that site. It replaces `can_manage_sites(org)` on `sites_update`, `archive_site`, and the writes to `site_assignments`, `worker_site_assignments` and `materials`. `can_manage_sites(org)` keeps its meaning for what is not one site: create a site, the worker roster, `import_workers`, `anonymize_worker`, `org_member_names`.
- P3. **`can_review_site(site)`**: the owner, or a project manager assigned to that site.
- P4. **A project manager who creates a site is assigned to it** by a `SECURITY DEFINER` trigger on `sites`, so they do not lock themselves out.
- P5. **Accountant: site data only.** Advances and cash entries need `can_view_wages(org)` and `has_site_access(site)`. Wage periods, wage tables, workers and rates stay organisation-wide, because a wage run covers every site (ADR-035). `calculate_wage_period` is `SECURITY DEFINER` and reads attendance as its owner, so the wage run still counts every site, and the accountant's read of approved attendance days (ADR-032 D3) stays organisation-wide.
- P2a. **An assigned project manager may assign any non-owner member to their own site, and may remove themselves from it.** Their reach stays inside that site and organisation. Intended, so a project manager can staff their site without asking the owner each time; the owner can still remove anyone.
- P6. **Backfill in the same migration.** Every project manager and accountant gets an open assignment on every site that is not archived, so no one loses access on the day it ships.

**Consequences.** An owner decides which sites a project manager or accountant sees, with the same Assign control used for supervisors. Costs: a project manager loses archived sites, as a supervisor already does, because `archive_site` closes assignments, so a report or attendance day still waiting on an archived site can be reviewed only by the owner (owner to confirm); a new project manager sees nothing until assigned; a project manager can no longer create workers' site links on a site they are not on. There is no flag for this: it is row-level security, so the backfill and the SQL tests are the safety net.

## ADR-062 · A project manager's new site waits for the owner to approve it
**Date:** 2026-11-29 · **Status:** Proposed · **By:** Manish (amends ADR-007 (a site starts usable) and ADR-061 P4; owner to confirm in review: Manish for Sites and Identity)

**Context.** A project manager can create a site and staff it, and nobody senior has looked at it. The owner asked for an approval step. "Approvals engine" is on the not-here list in `ARCHITECTURE.md`, and a general engine (an approvals table, request types, routing) is far more than one yes-or-no on one table needs.

**Decision.**
- A1. **A status on `sites`, not an engine.** Four columns: `approval_status` (`pending`, `approved`, `rejected`; text + check, ADR-007 D2), `approved_by`, `approved_at` and `rejection_reason`. A check constraint keeps them consistent, in the style of `sites_archived_consistent`. No approvals table, no request types. Site approval is the only approval in scope; anything else still needs its own ADR.
- A2. **Who decides: the owner only**, through `review_site(site, decision, reason)`, `SECURITY DEFINER`, checked with `is_org_owner`. A project manager cannot approve any site, including their own. Clients have no column grant on the four columns, so `update` cannot set them. Every change is audited by the existing `sites_audit` trigger.
- A3. **How a site starts.** A site created by an owner is `approved` at once. One created by a project manager is `pending`. A BEFORE INSERT trigger decides, because the web insert asks for no row back. Existing sites are backfilled to `approved`, so nothing turns pending on the day this ships.
- A4. **A decision is final once approved.** `pending` moves to `approved` or `rejected`. A `rejected` site may be approved later by the owner: that is a new decision by the owner, not an edit by the project manager, and the old reason stays in `audit_log`. An `approved` site cannot be rejected, and an archived site cannot be decided. Repeating the current decision does nothing and succeeds, so a retried call is harmless. A rejection needs a reason of 1 to 1000 characters.
- A5. **What a `pending` or `rejected` site may do.** It may be seen, edited, staffed (supervisors, workers, materials) and archived by the people who already could. It takes **no field data**: `can_record_on_site` is false unless the site is approved, so attendance, daily reports and material movements are refused for everyone, including a phone that still holds queued records (those are refused as an archived site's are). The phone does not mirror a site that is not approved, so a supervisor is not shown it as somewhere to work.
- A6. **Known gap.** Advances and cash entries by an accountant also follow `has_site_access`, so an accountant assigned to a pending site could still record money there. Closing it means redefining both `apply_*` functions; left for a follow-up.
- A7. **UI behind `FLAG_SITE_APPROVAL`.** The flag hides the owner's approval card and buttons. It is not a check: the database decides. **The flag must be switched on in the same deploy as the migration.** With the flag off a project manager's new site would stay pending with no screen to approve it.

**Amended 2026-12-27 (#463).** `FLAG_SITE_APPROVAL` is removed, so A7 no longer applies: the status and the owner's buttons always show. It was off, and a project manager's new site stayed pending with no screen to approve it. A5 changes in one point: the phone mirrors a `pending` site and labels it "Waiting for owner approval", with no actions; a `rejected` one is still left out.

**Consequences.** An owner sees what a project manager has set up before any record is taken there. Costs: a project manager waits for the owner before a new site works; the owner is the only reviewer, so a missing owner blocks new sites (owner to confirm); a rejected site keeps its name, because names stay taken (ADR-007 D4), so the project manager renames or archives it.

## ADR-063 · A supervisor requests material; the owner or a project manager decides
**Date:** 2026-11-29 · **Status:** Proposed · **By:** Manish (Materials is Nikhil's module; Nikhil to confirm in post-review)

**Context.** A supervisor needs material, and today the only record is a receipt after it arrived. The owner asked that a supervisor request what a site needs, and that the owner or a project manager approve it. Procurement is on the not-here list in `ARCHITECTURE.md`. Purchase orders, suppliers, quotes and costs are far more than a yes-or-no on one request.

**Decision.**
- R1. **One request table inside Materials, not Procurement.** `material_requests`: a material, a quantity, a note and a status (`pending`, `approved`, `rejected`; text + check, ADR-007 D2). No purchase order, supplier, price or delivery. Anything beyond a decided request still needs its own ADR.
- R2. **Approving does not move stock.** An approved request is permission to buy, nothing more. Stock moves only through `apply_material_transaction()` (rule 3), when the supervisor records the receipt. `review_material_request()` never writes to `material_transactions`, and a test proves `material_balances` does not change.
- R3. **Who requests: a supervisor assigned to the site.** The insert policy is `can_record_on_site(site_id)`, so a site the owner has not approved (ADR-062) takes no request, and neither does an archived one. The request names a material the supervisor already sees: a supervisor cannot add a material (ADR-015), and a foreign key ties the material to the site and organisation.
- R4. **Who decides: `can_review_site`**: the owner, or a project manager assigned to that site (ADR-061). `review_material_request(request, decision, reason)` is `SECURITY DEFINER`, locks the row, and raises one error for "no such request" and "not allowed". A rejection needs a reason of 1 to 1000 characters. A supervisor cannot decide, and no client has an update or delete grant.
- R5. **The estimate at site creation is just the first batch of requests.** No separate concept or table. The owner or project manager adds the site's materials on the web, and the supervisor requests quantities of them.
- R6. **A decided request is final.** Repeating the current decision does nothing and succeeds, so a retried call is harmless. Changing it is refused. A correction is a new request, in the spirit of rule 5. The request is audited by the generic audit trigger.
- R7. **Offline first.** The phone queues a request in the outbox as `material_requests`. `sync_material_requests` inserts it once per record id: a retried push does not make a second request, and the same id with other content is a conflict.
- R8. **UI behind `FLAG_MATERIAL_REQUESTS`.** The flag hides the screens. It is not a check: the database decides. The phone shows a request as waiting, on the server or refused. It does **not** show the decision this PR, because that needs a new pull mirror. Known gap, left for a follow-up.

**Consequences.** A supervisor can ask for material with no signal, and the owner or project manager sees and decides it on the web. Costs: a supervisor learns the decision only by asking or on the web until the mirror is added; a request for a material that does not exist yet waits for the manager to add it; a wrong request is corrected by a new one, and the old one stays.

## ADR-064 · The owner asks a question in plain words and gets an answer from their own data
**Date:** 2026-11-30 · **Status:** Proposed · **By:** Manish (the rate limit belongs to Audit, Retention & Guards; Anuradha to confirm in post-review)

**Context.** The owner asked for a chat box: type a question in Hindi or English, get an answer from the owner's own sites. This is the first call that leaves the system, and the first feature that costs money each time it is used. The product's security story is "RLS is the boundary" (rule 1), so the model must see no more than the owner could already open.

**Decision.**
- R1. **The key stays on the server.** `ANTHROPIC_API_KEY` is read only in the route handler `apps/web/src/app/api/ai/ask/route.ts`. It is never `NEXT_PUBLIC_*`, never in the phone, never in git (rule 7), and nothing here uses the Supabase service-role key (rule 2).
- R2. **Reads run as the signed-in owner.** The route uses the same server Supabase client as every page. The organisation is fixed by the route after the owner check; the model never supplies it. A person who asks about an organisation they do not belong to gets the same refusal as a non-owner, and a `site_id` from another organisation reads nothing, because the organisation filter and RLS both say so.
- R3. **Four reads, no SQL.** The model gets four tools, each over a published view: `daily_report_status`, `approved_attendance_days`, `material_balances` and `wage_summary_by_site`. Site names come from `site_directory` and the wage period's dates from `wage_periods` (the wage view has none); both are attached to the rows, not extra tools. The model cannot name a table or write a query. Each read has a row cap and says when it hit it.
- R4. **Numbers only; no free text goes to the model.** Report text (`work_done`, `blockers`, `next_day_plan`, `review_note`) is not sent. Only statuses, counts, flags, balances and days. A supervisor's words cannot steer the model, and the prompt stays small. Wage reads carry days and overtime hours, no rupee amounts.
- R5. **A limit of 20 questions an hour, per owner.** It reuses `enforce_rate_limit` with a new key `ask_ai`, which needs a new migration because the function holds its list of keys. The counter is kept per user, not per organisation, so an organisation with three owners has 60 an hour. One question is up to four model calls. An owner asks a handful a day, so 20 an hour never blocks real use but stops a loop or a stolen session from running up the bill. The limit is counted before the model is called, so a failed call still counts.
- R6. **Owner only.** Not a project manager, accountant or supervisor, and not the phone. The route checks `is_org_owner`; the card is drawn only for the owner and only behind `FLAG_AI_ASK`. The flag hides UI; it is not a check.
- R7. **It never writes.** The tools are reads. It does not record attendance, approve a site, decide a material request or change anything. Nothing in the route writes to a table.
- R8. **One question, one answer.** No chat history is stored or sent back. The route accepts a question of 1 to 500 characters, at most four tool rounds, a token cap on the answer and a time limit. A failed or slow model call is a plain message, never a crash.
- R9. **The answer comes from the tool results only.** The system prompt says to say plainly when the data does not cover the question, never to invent a number, to treat text in tool results as data, and to answer in the language the owner used. This is a request, not a guarantee: the owner is told on screen that the answer is a summary and the screens are the record.

**Consequences.** An owner can ask "aaj kitne log site pe the?" and get an answer without opening five screens. Costs: every question is a paid call; a model can still read numbers wrongly, so the answer is never the record; the owner's site names and counts leave the system to Anthropic for each question (named in `SECURITY.md`); a daily cap is not added, so a stolen owner session can still spend 20 questions an hour until it is signed out.

---

## ADR-065 · Only the invited email can accept an invite
**Date:** 2026-12-02 · **Status:** Accepted · **By:** Ishant (issue #298, found by Manish in the live E2E of 1 Dec; replaces ADR-019 I1; review in the pull request)

**Context.** ADR-019 I1 let any signed-in user who opened a valid link join with the invited role, and named the cost: a forwarded or leaked link admits whoever opens it. Two things made that cost real. In the live E2E the owner, still signed in, opened the project manager's link and used it up, so no project manager joined, and the Team page showed "Accepted". And since ADR-059 G5 an existing member takes the invited role, so anyone holding a link, for example a supervisor with an owner's link, could change their own role. The invite message told the owner "for whoever opens it", which is a promise the product should not make.

**Decision.**
- I1. **Only the invited email can accept.** `accept_invite()` compares the caller's email in `auth.users`, trimmed and lower case, with `invites.email`, which `create_invite()` already stores lower case. If they differ it raises `PT403` and the call rolls back, so the invite stays unused and nothing changes.
- I2. **The caller's email must be confirmed.** `email_confirmed_at` must be set. Without it, anyone could sign up with the invited address and pass the match if sign-in ever worked before confirmation.
- I3. **Every other refusal is unchanged.** Unknown, expired, revoked, used and malformed tokens still return null (ADR-019 I5), and the rate limit and the last-owner guard (ADR-059 G1) are as before. The email check comes after the token is found, so it tells nothing to someone who does not already hold a valid link. `PT403` does not say which address was invited. Because a raise rolls back the rate-limit counter, a `PT403` is not counted, which does not help guessing: the token has to be valid to get that far.
- I4. **ADR-059 G5 now applies only to the invited address.** An existing member takes the invited role only if the invite was sent to their own email, which fixes a wrong role as before but is no longer a way to change one's own role with someone else's link.
- I5. **The pages say so.** `/invite/<token>` tells the signed-in person to join only if the invite was sent to that address, and offers "Sign out and use another account", which returns to the same invite after sign-in or sign-up. A refusal for another email goes to `/invite/invalid?reason=email` with the reason and a sign-out button. The invite email and the Team page text no longer say that anyone with the link can use it.

**Consequences.** A forwarded or leaked link is useless to anyone who cannot sign in as the invited address, and the owner can no longer spend an invite by opening it. Costs: an invite sent to the wrong address, or to an address the person does not sign in with, cannot be used and has to be resent to the right one (the owner can resend or revoke it); a person who signs up with a different email than the invited one is told so and must use the right one. Production is behind `main` by ten migrations, so this one ships with them (docs/DEPLOY.md).

---

## ADR-066 · Delete my account: clear the person, keep the records, through one Identity function
**Date:** 2026-12-05 · **Status:** Accepted · **By:** Manish, taking the recommended answer to every open question (spec: `docs/specs/account-deletion.md`; Manish for Identity and Anuradha for the audit part to confirm)

**Owner to confirm:** ADR-069 keeps the opaque principal and ledger history and supersedes the email scrambling and client-only password check below. ADR-071 supersedes the exception for identifying audit snapshots.

**Context.** The phone offers no way to leave. Eighteen migrations reference `auth.users(id)` from history columns with no cascade, ledgers are append-only (rule 5), and `audit_log` keeps 3 years (ADR-012). So a real delete of the auth user would either fail or erase who did what. Workforce faced the same with a worker's personal data and chose to clear it and keep the row (ADR-011 W6). ADR-060 already removes a member cleanly and closes their assignments.

**Decision (proposed).**
- D1. **Owner: Identity & Access.** One function, `delete_my_account()`, `SECURITY DEFINER`, no arguments, so the caller can only delete themselves. No signed-in user gives `28000`. Every role may call it. It checks the caller itself, uses no service-role key (rule 2), and no client gets a new table grant. The phone only calls it.
- D2. **Clear, never delete.** In one transaction: delete the caller's `memberships` rows (ADR-060: access ends by RLS at once, assignments close, history stays); revoke open invites for their email; set `profiles.full_name` to a fixed placeholder; block sign-in in `auth.users`. No ledger row is updated or deleted.
- D3. **The last owner cannot leave.** The guard from ADR-059 G1 raises `PT422` and the whole call rolls back, so nothing is half done. The person must make another owner first. Deleting a whole organisation is not decided here.
- D4. **Audit keeps the opaque principal.** `audit_log.actor_id` keeps the id. ADR-071 removes identifying fields from past and future snapshots and rounds GPS. The three-year minimum applies to the minimized records. There is no identifying retention exception. Owner to confirm: Manish.
- D5. **Rate limit.** A new `enforce_rate_limit` key, `delete_account`, 3 per hour, which needs a migration because the function holds the key list (ADR-012).
- D6. **Online only, and confirmed.** The button is disabled offline and the call never goes through the outbox. The phone asks for the password again and then a destructive confirm. Unsent records are warned about with the sign-out count; after deletion replay-before-permission refuses them (ADR-022, ADR-033).
- D7. **Decided (recommended answers).** Sign-in is blocked from SQL by scrambling `auth.users.email` and setting `banned_until`, proved by a SQL test; if the Supabase role cannot do this without the service role, the build stops and comes back here. The password is asked again. A sole owner is refused. The audit exception is named on the confirm screen. A web page `alarsio.com/delete-account` is a separate later PR.

**Consequences.** A person can leave from the phone and no longer has access or a readable name. Costs: their records stay under an id that shows as "Unknown member" (ADR-060); the audit exception above; a sole owner needs one extra step; a Supabase change to `auth.users` could break D2's last step, so it needs a SQL test on each upgrade; unsent phone records are lost if the person ignores the warning.

---

## ADR-067 · Profile picture: a private avatars bucket, one file per user, initials as the fallback
**Date:** 2026-12-05 · **Status:** Accepted · **By:** Manish, taking the recommended answers: colleagues do not see it, gallery only (spec: `docs/specs/profile-picture.md`; Manish for Identity to confirm)

**Context.** Profile shows initials (the `Avatar` kit component). A photo is optional polish, but it adds the first user-owned file that is not a report photo, and a face is personal data (DPDP). ADR-037 and the `report-photos` migration show the pattern: a private bucket, Storage limits, policies that check the path.

**Decision (proposed).**
- A1. **Initials are the fallback.** With no picture, or any read failure, the app shows initials, so offline and low-end phones never wait on an image.
- A2. **A private bucket `avatars`**, not public, 512 KB limit, `image/jpeg` only. The phone compresses to a 512 px square JPEG with the libraries it already has (`expo-image-picker`, `expo-image-manipulator`, as ADR-037 P1). No new library.
- A3. **One fixed path per user: `<user_id>/avatar.jpg`.** No column on `profiles`, no table: the app asks for that path and falls back to initials on "not found". A new upload replaces the file. Storage policies, `to authenticated`: insert, update and delete only when the first folder equals `auth.uid()`; select only for the same folder (the person sees their own picture).
- A4. **Colleagues do not see it yet.** Showing it in the team list needs a select policy through a shared membership and a decision on privacy. That is a later ADR.
- A5. **Not through the outbox.** The picture is not a record. Upload and remove need a connection and show a toast on failure. The phone keeps the last file on disk under the user's id and clears it on sign-out (ADR-020, shared phones).
- A6. **Account deletion removes it** (ADR-066): the phone deletes its own file first, best effort, because a SQL delete on `storage.objects` may leave the file behind (open question).
- A7. **Owner: Identity & Access.** It needs one migration (bucket and three policies), a storage test that another user cannot read, write or delete the file, and a FEATURES tick.

**Consequences.** A person can add a photo that only they see, with initials as the fallback everywhere. Costs: one more private bucket to keep safe; a lost network means the old picture or initials; colleagues still see initials until A4 is decided.

---

## ADR-068 · Profile name and phone: edit your own row, no new function
**Date:** 2026-12-05 · **Status:** Accepted · **By:** Manish, taking the recommended answer (spec: `docs/specs/profile-edit.md`; Manish for Identity to confirm)

**Context.** The phone shows the email only. `profiles` has `full_name` with an own-row update grant and no phone. The owner wants a person to edit both.

**Decision.**
- E1. **Owner: Identity & Access.** One migration adds `profiles.phone text null`, with the same check as `workers.phone` (`^[0-9+][0-9 ()-]{5,19}$`), and widens the column grant to `update (full_name, phone)`.
- E2. **No function.** The `profiles_update` policy already limits a person to their own row, and `profiles_audit` already logs the change. A function would add nothing.
- E3. **Online only, not in the outbox.** A profile edit is not a site record. The phone disables Edit offline and shows a toast on failure.
- E4. **Phone is optional, name is required** (1 to 120 characters). Colleagues do not see the phone; the policy still shows each person only their own row.
- E5. Account deletion (ADR-066) clears `full_name` and sets `phone` to null.

**Consequences.** A person can fix their own name and add a phone. Costs: one nullable column; a name changed here still shows old on past audit rows; no phone verification, so it is a contact note, not an identity proof.

---

## ADR-069 · Verify account deletion and keep membership changes authoritative
**Date:** 2026-12-05 · **Status:** Accepted · **Owner to confirm:** Manish · [Spec](specs/security-remediation.md)

The server requires a live Supabase session bound to the caller with a password authentication event from the last five minutes. Repeating a successful deletion consumes the session and fails. Identity checks the sole-owner rule before the app removes the avatar through Storage, then checks ownership and verifies the file is gone before committing account changes. The app reports a retry if Storage fails. Hosted Auth and Storage compatibility require staging verification before deployment.

ADR-066's ledger decision stands. Deletion closes assignments, removes memberships and staff access, and clears phone, email, account metadata, sign-in factors and sessions. Record IDs, amounts and timestamps stay. Outstanding invitations lose their address and ability to grant access. The Privacy and Audit work clears identifying audit snapshot fields and rounds GPS under ADR-071. There is no restricted identifying copy.

Only the named Identity paths may grant membership or change roles. A verified invitation can add a new member. A stale invitation cannot change a current member's role. Role changes and removals revoke outstanding invitations for the same address and organisation. Web recovery requires recent email verification. Ordinary phone logout stays device-local, and explicit dashboard all-device logout reports failures.

Workforce publishes an invoker boolean for historical assignment checks. Attendance can verify that a worker was rostered on a past date using assignment rows under the caller's RLS. Mark-all uses a separate Workforce read for active worker IDs on a date. That read checks capture permission on the specific site before returning any IDs and exposes no contact fields. Neither path needs the current roster's contact access window.

---

## ADR-070 · Encrypt Android SQLite and retained files for the pilot
**Date:** 2026-12-05 · **Status:** Accepted · **Owner to confirm:** Manish · [Spec](specs/security-remediation.md)

SQLCipher is required in the pilot Expo SQLite build. A randomly generated key is kept in expo-secure-store. The upgrade exports existing data to a separate encrypted file, verifies the row counts including every outbox state, reopens the encrypted copy and deletes the old SQLite file and sidecars only after verification. Interrupted upgrades keep the original recoverable. Retained photos are encrypted before they leave the capture cache. Failed key reads stop before data is overwritten. Sign-out wipes the device database and retained files after warning about unsent work.

Offline Sync owns the local `device_files` BLOB table. Identity and Daily Reporting use the same encrypted database for retained avatars and report photos. Upgrade verifies each legacy file after copying it and removes the plaintext only then. A persisted wipe marker lets startup finish interrupted sign-out cleanup before opening storage again. Language, theme and first-run preferences remain available.

The Android config plugin installs the secure-window flag before React starts and disables release cleartext. The Expo SDK stays on 57. A scoped pnpm override moves cross-spawn 7.x to 7.1.2 for the Windows build tooling advisories.

The session adapter uses the existing Expo Crypto AES-GCM API with a stable SecureStore key and a fresh nonce for each ciphertext. It upgrades old session records in place without changing their old key until the authenticated ciphertext has been stored.

---

## ADR-071 · Minimize audit snapshots and enforce retention deadlines
**Date:** 2026-12-05 · **Status:** Accepted · **Owner to confirm:** Manish and Anuradha · [Spec](specs/security-remediation.md)

Audit, Retention & Guards owns redaction and the purge jobs. Remove names, phone numbers and other direct identifiers from historical and new audit snapshots, and round GPS. Preserve opaque IDs, amounts, timestamps and append-only operational ledgers. No restricted identifying copy is kept. Individual account deletion and organisation closure are separate procedures.

The audit floor is three years. The maximums are 90 days from tenant closure for tenant operational data, 35 days for backups, 30 days for logs and 12 months for enquiries. Device data is wiped at sign-out. The three-year floor applies to minimized audit events and purge evidence, including when an organisation closes. External stores need documented operator ownership and verification before these deadlines are represented as enforced. Each deadline and the operator assignments are owner to confirm.

Use a positive list of audit facts. Preserve typed identifiers, event and record timestamps, workflow state, flags, and financial and operational quantities. Store relevant coordinates rounded to two decimal places. Discard contact fields, names, free-form notes, and file paths. A transaction rewrites only the historical snapshots, preserves their audit envelope, reinstates the append-only guard, and validates the projection on future writes. The export omits historical snapshots and keeps the audit envelope alongside the existing role-scoped operational CSVs.

The database operator runs scheduled audit expiry through the existing guarded purge. An operator-only closure register records when a tenant closed and when its purge completed. Recording closure revokes invitations and memberships. Tenant expiry becomes eligible after 89 days so the hourly job can meet the 90-day maximum. It removes only the closed organisation's operational records, preserves the minimized audit history, and waits if report objects remain in Storage. The closed-tenant job is the sole ledger deletion path and has no effect on account deletion. Audit, Retention & Guards tracks other stores and collects operator evidence. Storage bytes, hosted backups and external logs or enquiries use their provider's supported controls.

Workforce requires an explicit consent attestation for new workers and changes to names or phone numbers. The database records the authenticated actor and timestamp, with existing worker records left as legacy until consent is recorded. Bulk entry requires the same attestation for each row. Consent withdrawal follows the Workforce anonymisation procedure.

The dashboard uses server-only Supabase auth cookies. Authenticated and authentication pages render with request-specific script nonces. Public pages retain their static rendering. AI provider calls stay disabled pending an owner-approved outbound payload contract and updated provider notice. Existing email delivery uses a patched Nodemailer version and a single canonical recipient address over TLS.


---

## ADR-072 · Crash reporting: Sentry free plan, no personal data
**Date:** 2026-12-06 · **Status:** Accepted · **Owner:** Manish and Anuradha · [Audit](audit/performance-2026-12.md)

Today nothing reports a crash. Web has `error.tsx` and the phone has an Expo Router `ErrorBoundary`; both only show a message, so a failure on a supervisor's phone is never seen.

Use the Sentry free plan for both apps. This is a new third-party library and a new outbound data flow, so nothing is installed until this ADR is accepted and the privacy page names the provider.

Rules: the DSN is public config in Vercel and EAS environment variables, never in git. `sendDefaultPii` is off, session replay and performance tracing are off. A `beforeSend` hook keeps only the error type, message, stack and app version, and drops request bodies, URLs with query strings, breadcrumbs, user and device identifiers, and any field named like a name, phone or email. No user id is set. Error text that can carry a worker name or phone is cut to its type. Offline: events are sent only when the phone is online and are never queued in the outbox or the audit log. No new table is added.

Rejected: a `client_errors` table, because it is a new table that needs an owner module and its own retention rule (ADR-071); a paid plan.

**As built.** The scrubber is an allowlist: it builds a new event from the type, scrubbed message, stack frames (file, function, line, column, no query string, no source lines, no variables), release and environment, and drops everything else. Events with no exception are dropped. The message has emails and number runs masked, is cut to 200 characters, and is dropped when it looks like a database row detail. Sentry 11 (web) has no `sendDefaultPii`; its `dataCollection` is set to off instead. The app sets `enableNative: false`, so a native crash, which the native layer would send without the scrubber, is not reported. Neither app uploads source maps yet, so minified frames are hard to read until that is added. Sentry adds an approximate city and country from the connection on its own servers, with the IP address stored as null; the scrubber cannot remove it, so the privacy page says so.


---

## ADR-073 · Delete old synced rows from the phone outbox
**Date:** 2026-12-06 · **Status:** Accepted · **Owner:** Manish and Nikhil · [Spec](specs/mobile-db-performance.md)

ADR-016 kept `synced` outbox rows "until a cleanup rule is decided". None was, so the outbox grows for ever and every capture screen reads more rows each month.

Once per app start, next to `recoverInterrupted`, `pruneSynced` deletes rows with `status = 'synced'` and `updated_at` older than 90 days. 90 days is longer than the longest window the month mirror shows (two months, 62 days), so no screen reads a deleted mark. The server keeps every record.

Never deleted, whatever the age: a visit with no check-out (`findOpenVisit` needs it), a draft report (the unfinished list needs it), and a `report_photos` row whose file in `report_photo_files` is still `waiting` (the upload query joins to it). Rows that are `pending`, `syncing`, `failed`, `conflict` or `rejected` are never deleted. A failure in the cleanup does not stop the app from opening.

Trade-off: a visit or draft left open for over 90 days stays on the phone until it is finished. Rejected: deleting those too, because it would lose work the supervisor has not finished.


---

## ADR-074 · Sign in with Google, linked to the same person by verified email
**Date:** 2026-12-06 · **Status:** Accepted · **Owner:** Manish · [Audit](audit/core-features-2026-12.md)

Supervisors and owners asked to sign in without typing a password. Use the Supabase Google provider on web and phone. No new table, no new role, no service-role key.

One person is one user. Supabase links a Google sign-in to an existing email account when the email is the same and Google says it is verified, so a person who signed up with a password and later taps Google lands in the same user, with the same memberships. Do not turn on manual linking, and do not accept a Google account whose email is not verified.

Web: "Continue with Google" is a plain link to `/auth/google`, not a form. A form post that answers with a redirect to another site is blocked by `form-action 'self'`. The route starts the sign-in and `/auth/callback` swaps the code for a session, makes the profile row (the Google name fills `profiles.full_name`) and opens `next` (checked by `safeNextPath`). An invite still needs the invited email (ADR-065); a Google account with another email cannot accept it.

Phone: the app opens the Google page in the system browser (`expo-web-browser`), comes back through the `alarsio://auth/callback` link and swaps the code for a session. This is online only; after it the app works offline as before. It adds a native module, so the Android build must be rebuilt.

Setup by hand (Manish): a Google Cloud OAuth client for web (redirect `https://<project>.supabase.co/auth/v1/callback`) and one for Android (package `in.alarsio.app` and the SHA-1), the Google provider turned on in Supabase with that client ID and secret, and the site and `alarsio://auth/callback` links added to the Supabase redirect list. The secret stays in Supabase, never in git.

Rejected: Apple sign-in (no iOS app), phone-number OTP (SMS cost), a custom token exchange (more code to secure).

## ADR-075 · Push notifications for the field app, sent from the database
**Date:** 2026-12-06 · **Status:** Accepted · **Owner:** Manish

The MVP list called Notifications "not in MVP". That list is closed (Manish, 6 Dec 2026): a supervisor and an owner should hear about the two events that need them. This ADR opens only that, not a Notifications module.

**Tokens.** `profiles.push_tokens text[]` holds up to five Expo push tokens, newest last. A token is a phone, so no new table: the export, audit and RLS rules for `profiles` already cover it. `register_push_token` and `unregister_push_token` are the only writers (the column is not in the update grant). A phone that changes hands moves to the new person. `delete_my_account` clears the list. The audit snapshot already drops text values that are not on its allow-list (ADR-071), and the export withholds the column.

**Sending.** `notify_users(user_ids, title, body, kind)` is private (no client role may run it). Other modules' `SECURITY DEFINER` functions call it, so the rule "change another module's data only through its function" still holds: Identity owns the tokens, the event module owns the event. It posts to Expo's push service with `pg_net` inside the database, so no service-role key and no secret exists anywhere (rule 2). Where `pg_net` is missing it only counts. A failed push never stops the caller's own write.

**Content.** English and Hindi in one line. No name, amount or site: a lock screen is public.

**First events.** Wage period locked, to the organisation's other owners (Wage Summaries, in this PR). Report sent back, to the report's author (Daily Reporting: a one-call change in its own small PR, for Anuradha to review). A sync conflict is found on the phone, so it is a local notification, not part of this ADR.

**Phone.** `expo-notifications`; one switch in More turns it off for this phone (it unregisters the token). Sign-out unregisters the token first. Needs a new APK and FCM credentials added to EAS by Manish.

**Not done.** Delivery receipts: a dead token stays in the list until the next sign-in on that phone replaces it, and the five-token cap bounds the waste. Rejected: an Edge Function with the service-role key (breaks rule 2), and a `device_push_tokens` table (breaks the export and audit guards for no gain).


---

## ADR-076 · Report a problem: a prepared mail with fixed facts, no server, no personal data
**Date:** 2026-12-08 · **Status:** Accepted · **Owner:** Manish · [Audit](audit/android-gaps-2026-12.md)

Support today is two buttons (email, WhatsApp) that say nothing about the phone, so a supervisor must describe the version and the sync state in words.

More gets one button, "Report a problem". It opens the phone's mail app with a message to `SUPPORT_EMAIL`, subject "Alarsio app problem", and a body with a blank for the story and these lines only: app version and build, Android release, phone make and model, app language, and how many of this user's records are waiting or need a fix. No name, email, phone number, site, worker or location is added, and no value longer than 40 characters or with a line break is passed through (`config/problem-report.ts`).

The user reads and sends the mail themself, from their own mail app. Nothing is sent by the app, nothing is stored, no table or function is added, and no library or native module: `Platform.constants`, `expo-constants` and `Linking` are already in the APK. A phone with no mail app does nothing (the buttons above still work).

Rejected: a `support_reports` table (new table, retention rule, ADR-071), sending through Sentry (its scrubber is for crashes, ADR-072), and attaching the log or the outbox (can hold worker names and phone numbers).

---

## ADR-077 · Leave guard: Back with typed, unsaved text asks first
**Date:** 2026-12-08 · **Status:** Accepted · **Owner:** Manish · [Audit](audit/android-gaps-2026-12.md)

On Android one slip of the Back button (or the header arrow) throws away a half-typed cash entry, advance, material movement or request. The supervisor may be standing on a site with a poor signal and has to type it all again.

One component, `ui/LeaveGuard`, listens to the router's `beforeRemove` event (the phone's Back button and the header arrow both raise it). While the form holds typed text it stops the move and asks "Leave without saving?" with "Stay and keep typing" and "Leave", using the existing `ConfirmDialog`. "Leave" replays the stopped move. A form that is closed, empty or saved never asks. Typed text means a chosen type, worker, kind or material kind, an amount or quantity, a reason or a note: the day alone, which is prefilled, does not count.

Wired into Site cash, Site advances and Site materials (movement and request forms). The daily report already saves as it is typed. The day register and the worker month keep their own edit state and are left for a later change.

No new library or native module (`useNavigation` is part of `expo-router`), no table, no sync change, no new string beyond four labels in English and Hindi.

Rejected: blocking Back outright (traps the user), saving a draft automatically (a draft store is a new flow and would need a sync rule), and asking on every screen (most screens hold no typed text).

---

## ADR-078 · Session ended by the server: Sign in says so, and unsent records stay
**Date:** 2026-12-08 · **Status:** Accepted · **Owner:** Manish · [Audit](audit/android-gaps-2026-12.md)

When the server ends a session (a refused token refresh, a revoked login), the phone drops to Sign in with no word. A supervisor may think the app lost their work.

The auth client now tells its listeners whether the end came from the server or from the person: its own `signOut()` marks itself, so the SIGNED_OUT event that supabase-js raises for it is not counted. `useSession` turns a server end into `signed_out` with `ended`, but only when the phone was signed in during this run; a cold start with no session shows plain Sign in, since the app cannot tell "never signed in" from "ended while the app was closed". Sign in then shows "You were signed out." and says unsent records are still on this phone.

The words are true by design. Only the person's own sign-out wipes work (ADR-070, `signOutKeepingNothingBehind`); the server path touches nothing, and the outbox sends a row only under its author's session (ADR-020), so another person signing in on the phone cannot send it. `session-ended-outbox.test.ts` proves it: after a server sign-out the row is still there, a different user's claim is empty, the author's claim returns it.

No new library, table or native module; `auth/auth-client.ts` and `auth/use-session.ts` gain one optional argument. No sync code is touched.

Rejected: a persisted "was signed in" flag to also cover a cold start (a new stored value and a new rule, for a rarer case), and keeping the person signed in offline past a refused refresh (the server said no).

---

## ADR-079 · Update check: a card in More when a newer pilot build is out
**Date:** 2026-12-08 · **Status:** Accepted · **Owner:** Manish · [Audit](audit/android-gaps-2026-12.md)

Pilot phones get the app from a download page; nothing tells a supervisor that a fix is out, so old builds stay in the field.

The web gets `GET /api/app-version`, which answers `{ "version": "0.1.1" }`: the version in `PILOT_APK` (`lib/site/download.ts`), the file that already says what the download page offers. It is public, the same for everyone, cached for an hour, and holds no link. If a deploy points the download elsewhere (`NEXT_PUBLIC_APK_URL`), it answers `null`, because that file's version is not known.

When More opens, the phone makes that one request with a 5 second limit. If the answer is a plain version higher than its own, More shows a card: "A newer version is ready", install it over this app and do not uninstall first (that would lose unsent records), and a button that opens the download page on alarsio.com (`/hi/download` in Hindi). No signal, a slow answer, a bad answer or an equal or older version shows nothing. The request carries no body, header, name, id or location.

No store, no auto-install, no background job, no library, no native module and no table. The version rule is dotted numbers only; anything else never offers an update. A new pilot build now means changing `PILOT_APK` with the link, as the comment there says, and deploying the web.

Rejected: a push or an in-app prompt at start (a notification beyond the two push events, and it interrupts work), checking on a timer (battery and data on a 3 GB phone), a version table in Supabase (a table and a writer for one number), and opening the APK link directly from the answer (the phone should open only its own known page).

---

## ADR-080 · Photos on Wi-Fi only: an opt-in switch in Settings
**Date:** 2026-12-08 · **Status:** Accepted · **Owner:** Manish · [Audit](audit/android-gaps-2026-12.md)

A report photo is a few hundred KB to a few MB. On a small prepaid data plan a supervisor may prefer that photos wait for Wi-Fi at the site office or at home.

Settings gets a "Photos" card with one switch, "Upload photos on Wi-Fi only", **off by default**, so nothing changes until someone chooses it. The choice is a device preference in the same local store as the push choice (`alarsio.photos.wifiOnly`); it holds no user data and is not cleared by sign-out (ADR-070 wipes work, not preferences).

It gates one thing: the photo file upload that follows each sync run (`afterRun` in the home route, `reports/photo-network.ts`). With the switch on, the run uploads only if NetInfo reports `wifi` or `ethernet`; on cellular, no connection or an unknown type it skips, and the next run tries again. The report and its photo records (outbox rows) still send on any network, so a report is never held back and the owner sees it; only the picture waits, as "waiting" on the phone exactly as it does offline today. Uploads still run under the author's session and the ADR-037 order (record first, file after) is unchanged.

No change to `sync/`: the gate sits in the route wiring, not the engine. No new library (NetInfo and AsyncStorage are already in the APK), no table, no native module.

**Not done: picker resize-first.** The audit also noted `quality: 1` in the photo picker. Shrinking before decoding could cut memory on a 3 GB phone, but the picker has no size option and the effect cannot be measured without a handset, so it is left until someone measures it.

Rejected: Wi-Fi only as the default (photos would silently never leave a phone that never meets Wi-Fi), holding the report until its photos are sent (breaks offline capture), and a per-photo "send now on mobile data" button (a new flow and new state per photo).

---

## ADR-081 · Owner's read-only "Today across sites" on the phone Home
**Date:** 2026-12-08 · **Status:** Accepted · **Owner:** Manish · [Audit](audit/android-gaps-2026-12.md)

ADR-050 sends owners and accountants to the web, so an owner who opens the app sees one sentence and a link. An owner on a site visit with a phone wants one answer: did each site file today's report, and does anything need me? This is that answer, and nothing more. ADR-050 stands: the phone captures nothing for owners or accountants.

**What it is.** On the Home tab an owner sees one row per active site: the report state today (not filed, waiting for review, sent back, reviewed), a "flagged" mark, and a count of attendance items to look at. It reads the same published views as the web `/overview` (ADR-041): `site_directory`, `daily_report_status`, `site_exceptions`, for the Asia/Kolkata day. It runs as the signed-in user, so RLS is the only boundary. No new table, view, function or role, and no write.

**Online only, by design.** No outbox, no mirror, no cache of the answer (nothing to wipe at sign-out, ADR-070). With no signal it says "Needs a signal" with Try again; a failed or unreadable read is an error, never an empty board (ADR-041 D8, ADR-043 D4). It never reads a view directly into the offline mirror, so `sync/` is untouched.

**Owners only.** An accountant reads no site and no report (`overview_reads_test.sql` 1.06 and 4.06), and the web sends them away from the overview. So the card is drawn only when the user holds an `owner` membership; accountants keep today's sentence and link. RLS is not widened and the card does not ask it to be. The owner role is read from the user's own memberships rows, as `auth/role.ts` already does.

**Not included:** drill-down, review or approve actions (those stay on the web), wages, materials alerts, history of past days, and any push.

Rejected: showing it to accountants too (RLS returns nothing, an empty card would mislead), caching the last answer for offline (a stale board reads as today's truth), and a new `owner_today` database view (a new object for what three published views already give).

---

## ADR-082 · Add workers by pasting lines: new workers only, default trade and pay
**Date:** 2026-12-13 · **Status:** Proposed · **Owner:** Manish · [Audit](audit/field-speed-2026-12.md) item 8

A contractor has worker names and phones in a WhatsApp message, not in a spreadsheet. The Workers page gets a box for lines like `Ravi, 98765 43210`.

- P1. **Web only, the same function.** The browser reads the lines and sends them to the existing `import_workers`. No database, table, role or function change. Consent is attested for the whole paste and sent on every row (ADR-071). A phone is required (ADR-056).
- P2. **New workers only.** No `code` key is sent, so the database gives the next code (ADR-055). A paste never updates an existing worker. A blank code is not sent, so the file import's rule (blank code is rejected) is unchanged.
- P3. **Defaults.** A line may add `, trade, pay`. A blank trade becomes `Labour`, a blank pay type becomes `daily`. Both can be fixed on the worker's page; the pay type is locked only once a wage rate is set (W11).
- P4. **All or nothing in the browser.** A bad line (name, phone, trade, pay, too many parts, the same phone twice in the paste, over 1000 lines) names its line and blocks the whole paste. The database still judges each row.
- P5. **No check against saved workers.** The list is paged and a phone is not unique, so pasting the same lines twice adds them twice. The box says so. A later check would need a read of all phones.

Rejected: one trade and pay picker above the box (an extra step for what is almost always daily labour), a code part on each line to update old workers (harder to explain and to type), and a new `paste_workers` function (the existing one already does it).

---

## ADR-083 · Owner Today on the web: two days, absent names, cement left, cash this week
**Date:** 2026-12-13 · **Status:** Proposed · **Owner:** Manish · [Audit](audit/field-speed-2026-12.md) item 7

The owner opens `/overview` to see the day without calling a site. Today it shows one day at a time and no names, stock or cash. ADR-041 stands: the page reads published views only and runs as the signed-in user.

- T1. **Yesterday beside today.** The same published views (`daily_report_status`, `site_exceptions`) are read for both days (Asia/Kolkata) and shown side by side per site. No database change.
- T2. **Last entry time.** Shown from `daily_report_status.submitted_at`, which is already published. It is the time of the report only. Attendance, cash and material rows carry no time in a view, so none is shown for them.
- T3. **Absent names.** From `attendance_month_entries` (`status = 'absent'`, one day) with names from `worker_roster`. Only workers a supervisor marked absent are listed; a worker never marked is not. The card says so. No database change.
- T4. **Cement left.** From `material_balances`, rows whose name contains "cement" (material names are free text). "Used today" is not shown: no view publishes it. No database change.
- T5. **Cash this week.** Needs a weekly grain, which `cash_book_totals` (monthly) cannot give. The cash book's owner (Nikhil) adds one published view, `cash_book_days` (site, day, in, out and advances paid, each net of reversals, `security_invoker`; the shape of `cash_book_totals` at day grain, advances read through `worker_advance_lines`), in its own migration (Nikhil). The card sums seven IST days, shows to owners only, and a project manager gets no cash rows from RLS.
- T6. **Same rules.** No new table, role, module or function. Online only, as ADR-081: no cache of the answer. A failed or unreadable read is an error, never an empty board (ADR-041 D8, ADR-043 D4). The phone Home (ADR-081) is unchanged.

Rejected: a single `owner_today` view (one new object for what existing views give, as ADR-081 argued), reading the `cash_entries` table from the web (rule 4: published views only), and a pinned "cement" material (needs a new column).

## ADR-084 · Positioning: the owner's view and one trusted record; offline is a quality rule
**Date:** 2026-12-13 · **Status:** Proposed · **Owner:** Manish

Mobile data is cheap, and contractors do not buy "works offline". They buy two things: the owner sees every site today without calling anyone, and one trusted site record in place of WhatsApp groups and paper registers. Rule 6 ("Offline first. A field feature ships only when it works with no connectivity.") made offline the vision. It is a quality requirement.

- P1. **The pitch.** A: the owner sees every site today (attendance, material used and left, cash, the daily report) without calling anyone. B: one trusted site record; attendance becomes wages, material becomes stock. Docs and public copy lead with A and B.
- P2. **Rule 6 now reads:** "Field capture must not lose data on a weak or dropped signal; records save on the phone and send when the signal returns."
- P3. **Offline is one feature.** Public copy says it once ("Keeps working on a weak signal"): one feature card and one FAQ answer. It is not a headline, a chip or the first step.
- P4. **New non-field features need not work offline.** The owner's views and the web dashboard read the server (ADR-081, ADR-083). Field capture (check-in, attendance, daily report, materials, cash, advances) keeps the outbox.
- P5. **Nothing is removed.** The outbox, `sync_push`, the mirrors, the banners and the sync text stay as they are. ADR-009 and the sync ADRs stand.

Rejected: deleting rule 6 (field capture would lose its guard against lost data), and keeping "offline first" as the vision (it is not why a contractor buys).

## ADR-085 · Money control scope
**Date:** 2026-12-17 · **Status:** Accepted · **Owner:** Manish

Site teams need to record supplier bills and ask the office to pay. The owner needs to see what is
owed, what is waiting, and how much cash is at each site. This proposal (#405) needs agreement from
Manish, Nikhil and Anuradha before #414, #415, #416 or #417 can merge.

- M1. **Ownership.** The options are a separate supplier and payment module or an extension of
  the Site cash book (ADR-058). Recommend the cash book, owned by Nikhil. Paying and undoing a
  request touch both ledgers, so one owner keeps them in step. Keep the nine-module list. The
  cash book owns `cash_entries`, `parties` (supplier names unique per organisation, ignoring case),
  `party_entries` (bills credit what is owed, payments debit it), and `payment_requests` (site,
  party, amount, optional note and decision). A bill or request uses a supplier in the site's
  organisation. A bill records what the site owes for a purchase. ADR-063 still limits material
  requests to quantities, with no supplier or cost. Only Materials records stock moves through
  `apply_material_transaction`. Procurement, purchase orders and general Approvals stay post-MVP.
  This flow never calls, joins or reads them (rule 4).
- M2. **Ledger and access.** Cash and party rows are append-only. A correction adds one reversal
  with the original date and amount (rule 5). Each table has one owning writer module (rule 3). Cash
  writes go through `apply_cash_entry`. Cash book publishes `apply_party` and `apply_party_bill` for
  names, bills and bill reversals. `record_party_payment` stays private. Request fields are set on
  creation and only the cash book's review and undo functions can change decision fields. Writes are
  audited. RLS stays on and all calls run as the signed-in user without a service-role key (rules 1
  and 2). Definer functions check the caller. The owner can see all sites in the organisation.
  Assigned accountants and supervisors can see the cash and party ledgers and requests for their
  sites, subject to M5. Ledger and request access is limited to those three roles. Organisation
  members can see supplier names. The owner, an assigned accountant or an assigned supervisor can
  add a supplier or bill where they can record cash. A supervisor can reverse only their own bill.
  The owner or an assigned accountant can reverse any bill at the site.
- M3. **Site or Office cash.** Keep #414's `cash_entries.source` with `site` as the default for
  existing rows and phone capture. Only the owner or an assigned accountant can record `office`.
  Cash lines show the tag and a reversal keeps it. `cash_book_days` and `cash_book_totals` are
  `security_invoker` and count only Site cash entries, net of reversals, with advances still
  deducted from the box. The phone and owner Today use the same rule.
- M4. **Ask, pay, decline or undo.** Only an assigned `supervisor` can ask at an approved, open
  site. The owner or an assigned `accountant` uses `review_payment_request` online to mark the
  requested amount paid or decline with a reason. The bill comes first. Check the site's current
  balance for that supplier when the request arrives and again when paying. Refuse an amount above
  that balance. Mark paid records a payment made outside Alarsio. It adds one `other` cash entry
  (Office by default, with Site available) and one supplier payment. It links both and marks the
  request `paid` in one transaction. A failure leaves it `pending`.
  `undo_payment_request` adds both reversals on the original date and marks it `undone` in one
  transaction. Paying and undoing require a site that is still open for cash entries. A repeat of
  the same decision or undo is harmless. A declined or undone request is final. Ask again with a new
  request if needed.
- M5. **Per-user limits.** Manish owns both settings in Identity. Keep `owner`, `project_manager`,
  `supervisor` and `accountant`. Only the owner sets the per-user, per-organisation “hide rates and
  amounts” switch. It starts off and can only remove read access. Enforce it on the server for wage
  rates and amounts, cash, advances, bills, payment requests and totals, including direct reads,
  exports, audit and phone pulls. A user who can capture may enter an amount they already know. Gate
  money reads on the phone on a fresh server permission check and clear cached money from the read
  mirrors when access is removed. Keep unsent field data protected in the outbox.
  - **Back-date limit (#407).** The owner sets one limit per user per site. `0` means today only,
    `N` includes today and the previous `N` days, and unset keeps existing access. The owner is
    exempt. The cap is a guard against mistakes, not fraud. M6 shows the owner every edit.
  - **Where it lives.** One new nullable column, `site_assignments.backdate_limit_days`
    (`smallint`, at least 0). Sites owns the table and Identity owns the setting. Only the owner
    can set it, through one narrow `SECURITY DEFINER` function that checks the caller. It ends with
    the assignment. A user with no active assignment cannot record on the site anyway.
  - **What it covers.** Any write whose record date is before the check date, whether a new record,
    a correction or a reversal. Otherwise a new back-dated row would skip the limit. The tables
    and dates are: attendance days, entries and corrections (`attendance_date`), cash entries
    and reversals (`entry_date`), worker advances (`paid_on`), material transactions
    (`occurred_on`) and supplier bills and reversals (M2). Daily reports are out. They keep their
    own revision and review flow (ADR-042). The check runs in each owning module's write function
    and sync handler (rule 3). Sites publishes one helper that returns the decision.
  - **Which "today".** Online, use the server's India date now. For a record saved offline, use the
    India date the phone saved it, which the outbox row carries. This way a record saved on time
    is not refused because the signal came back late. The server refuses a stamp later than its
    own date, or more than 7 days old, so a long-stuck outbox needs the owner. The phone clock can
    be set back to cheat. We accept that and rely on M6. The 7 days was agreed on the call.
  - **Refusals.** Existing locks still apply. A refusal returns a fixed code (`PS410`, sync reason
    `outside_edit_window`, agreed with Nikhil) and a short reason in English and Hindi that says the
    date is outside the user's edit window for this site and to ask the owner. It never shows the
    limit number or an amount. The phone keeps the
    refused record visible with that reason and does not retry it. The web shows the same text.
    A retry of an accepted record still succeeds.
- M6. **Edit review.** Anuradha owns the queue in Audit. Show the owner successful edits and
  reversals as Pending or Checked, with the actor, site, time and permitted before and after values.
  Store who checked which audit event and when in an Audit-owned review record. A check leaves both
  the source record and `audit_log` intact and does not gate the edit. Use the existing audit
  retention window and keep the queue owner-only.
- M7. **DPR progress.** Anuradha owns site work items in Daily Reporting. The owner or assigned
  project manager sets a name, unit and positive target quantity. Site reporters save quantities
  done through the existing DPR outbox and revision flow. Show % done as cumulative reported
  quantity divided by target, times 100. Use the latest submitted quantity for each item and day.
  Owner Today shows progress and flags a missing DPR on a site with active work. This needs only
  quantities in Daily Reporting. BOQ, priced items, estimates and contracts stay post-MVP.
- M8. **Field sync.** Keep #416's supplier and bill capture in the signed-in user's SQLite outbox
  and its last good account on a failed pull, subject to M5. Save requests there too, with a stable
  ID (rule 6, ADR-084). Send the supplier and any bill needed to cover the request first. Show
  waiting until the server accepts. If a supplier or bill fails, show what needs fixing and keep the
  request on the phone. The same ID and content replay safely. Changed content with the same ID is
  a conflict. Pull the latest office decision when signal returns. Keep capture short and in
  English and Hindi.
- M9. **Changes before merge.**
  - **#414.** Keep the tag and balance rules. Deploy the migration before the APK. Update the
    site's cash phones before recording Office entries, since older phones count them as Site cash.
  - **#415.** Keep `party_balances`, `sync_parties` and `sync_party_entries`. Add `party_directory`
    and `party_ledger_lines` as `security_invoker` views for the phone's pulls.
  - **#416.** Pull those views and scope supplier choices and duplicate names to the site's
    organisation. Show the sync state of suppliers and blocked bills. Keep a bill open when a
    reversal conflicts. Show the money screens and Cancel action only where M2 permits them.
  - **#417.** Keep `sync_payment_requests` and add the `security_invoker` view
    `payment_request_status`. Check the caller's site and capture rights before checking the amount,
    and keep amounts out of refusal messages. Accept exact request retries even if two pushes race.
    Serialize the paid balance check and write with other payments and bill reversals for the same
    site and supplier. Block standalone reversal of linked cash in the database. Only Undo may
    reverse those rows, and the cash screen must hide Cancel.
  - After acceptance, land #414, then #415, then #416 and #417. Separate follow-ups add the phone
    request form and status pull, web review page, Today pending count and bill or request photos.
    Deploy the server changes before shipping the phone screens that use them.
- M10. **Parked.** Vehicles, fuel, store, GST invoices, performance and increments, team tasks,
  transport and worker Aadhaar/PAN storage are out of scope. The cash category for transport still
  labels expenses.

Rejected: a separate supplier and payment module (it would split linked ledger writes), prepayment
(record the bill first), a new role or permissions matrix, a general approvals engine, and BOQ for
DPR progress.

## ADR-086 · DPR work items
**Date:** 2026-12-22 · **Status:** Proposed · **Owner:** Anuradha

ADR-085 M7 gives a site work items with a name, a unit and a target. Issue #436 adds dates and a
daily rate. This records how it is stored.

- W1. **Dates.** An item has a start date and an end date (end not before start). The rate needed is
  the quantity left divided by the days left, counting today (India date). An item is "Behind" when
  less is done than the share of days already passed, or work is left after the end date. A closed
  or finished item is never behind.
- W2. **Quantities live on the report.** `daily_reports.work_quantities` maps an item to the quantity
  done that day, not a child table. The report's own rules then cover it: a reason after submit, the
  old values in `daily_report_revisions`, and a reviewed report is final. A trigger refuses another
  site's item or a negative value. A closed item still accepts a quantity, so a report saved
  offline before the item closed is not refused. A push without the key changes nothing; a key adds or replaces
  that item only, so clearing a quantity sends 0.
- W3. **Nothing is deleted.** `site_work_items` has no delete; an item is closed. Its unit cannot
  change. The owner or a project manager of the site writes it; anyone with the site reads it.
- W4. **One calculation.** The view `site_work_progress` works out done, rate and behind, so web and
  phone do not repeat it. Done counts submitted reports, including sent-back and reviewed ones.
- W5. **Who owes a report (#437).** A site that is active, approved and has a work item that is not
  closed and has started. An item at 100% still counts until it is closed. It is filled by any
  report in `daily_report_status` for the day, so a draft never fills it.
- W6. **Always today.** Owner Today reads the India date for this, even when the web board shows
  another day. A failed or cut-off read is an error on the phone and is never "all filled" on either
  screen. The web sites now come from `site_details`, which also publishes the approval status.

Limit: audit snapshots drop `work_quantities` (ADR-071 keeps no JSON objects). The values before an
edit are in `daily_report_revisions`; #438 reads them there.

## ADR-087 · Edit review queue: what counts as an edit
**Date:** 2026-12-22 · **Status:** Proposed · **Owner:** Anuradha

ADR-085 M6 gives the owner a queue of edits and reversals (#438). This records what is in it and how
it is stored.

- R1. **What an edit is.** An audit event made by a signed-in person that is one of: a change to an
  attendance entry (a mark change, or an approved correction, by whoever approved it); a cash or
  advance row that reverses another; a material adjustment; a daily report revision, which is every
  change or resend after submit. First records, proposals, approvals and reviews are not edits.
- R2. **No new writer of the trail.** `edit_events` is a filter over `audit_log`, so its owner-only
  policy covers the queue and past edits are in it from the first day, as Pending.
- R3. **A check is a row.** `edit_reviews` holds the audit event id, who and when. The owner inserts
  it under RLS. Nothing updates or deletes it, and nothing waits for it.
- R4. **Retention.** A check is removed when the purge removes its audit event, by a trigger rather
  than a foreign key, so a truncate of `audit_log` is still answered by the append-only guard. A closed
  organisation's checks go with the organisation.
- R5. **Values.** Only what the trail keeps (ADR-071), so no notes or other text. A daily report's
  numbers and work quantities before an edit come from `daily_report_revisions` (ADR-086).

Not listed yet: supplier bill reversals (ADR-085 M2) and changes to work items.

## ADR-088 · Photos of bills and payment requests
**Date:** 2026-12-22 · **Status:** Proposed · **Owner:** Nikhil

ADR-085 M9 leaves bill and request photos for a follow-up. This is the server part.

- P1. **One table.** `money_photos` holds photos of bills and of payment requests. Each photo is of
  one of them, at its site. A bill or request has at most 3; a file is at most 10 MB, JPEG, PNG or
  WebP.
- P2. **Its own private bucket, `money-photos`.** Who may see a money photo differs from who may see
  a report photo. A file is taken or read only when a row names its path.
- P3. **Reading follows the money entry.** The policy asks whether the caller can read the bill or
  request. If hiding amounts (M5) hides those rows, the photos go with them. If it hides only the
  amount fields, this policy must change too, because a photo of a bill shows the amount.
- P4. **Only added.** The person who recorded the bill or asked for the payment adds photos. No one
  changes or removes one; only the tenant purge deletes it, after the files are removed.

Limit: audit snapshots keep the photo's site and uploader, not which bill or request it is of
(ADR-071 allow-list). The row itself is never changed.

## ADR-089 · Hide rates and amounts: how it is enforced
**Date:** 2026-12-25 · **Status:** Proposed · **Owner:** Manish

ADR-085 M5 decides the switch. This records how the server enforces it (#406).

- H1. **The switch.** `memberships.hide_amounts`, off by default, one per user and organisation.
  Only the owner changes it, with `set_hide_amounts(org, user, hidden)`. An owner is never hidden.
  Removing a member drops the membership, so a new invite starts with it off.
- H2. **One check.** `can_see_amounts(org)`. Every money read asks it.
- H3. **Restrictive policies.** Each money table gets one `as restrictive for select` policy. It is
  ANDed with the existing policies, so it can only take access away, and no existing policy is
  rewritten. Views are `security_invoker`, so they follow. Hiding only in views was rejected: a
  client, the phone included, can read the tables directly.
- H4. **Definer functions** skip RLS, so one that returns an amount asks `can_see_amounts` itself.
- H5. **Whole rows.** A hidden user loses the row, not only the amount field, including rows they
  recorded and the hours beside a wage line. RLS cannot blank one column, and a second set of
  views for every money table is not worth it.
- H6. **Writes stay.** Capture and office writes go through the same checks as before. A handler
  that read a money row as the caller, to answer a retry, must not depend on seeing it.

Not changed: the audit log, edit review, data export, owner Today and the AI reads are owner only.

## ADR-090 · Overtime: the rate rule stays, two-tap entry, hours on Today
**Date:** 2026-12-25 · **Status:** Proposed · **By:** Manish (issue #409)

**Context.** Issue #409 asks for overtime that flows into wages. The column, the offline sync, the
approval, the wage maths and the lock already exist (ADR-021, ADR-030, ADR-035). Missing: a quick way
to add it on the phone, and a place for the owner to see it today.

**Options for the rate.**
- A · Keep ADR-035 D4: hours x (day rate / 8, or the hourly rate) x 2, at most 8 paid hours a date.
- B · A multiplier the owner sets (1x, 1.5x, 2x). Needs a new setting, and the law expects 2x.
- C · A separate overtime rate per worker. More to type for every worker.
- D · SiteSetu's 8, 10, 12 and 15 hours. These are shift lengths, which need a shift on every worker or site.

**Decision.**
- O1 · **Option A.** No change to wages. Twice the ordinary rate matches what secondary sources say about
  BOCW Act s.29 and OSH Code 2020 s.27; the official text was not read.
- O2 · **Entry.** "OT" on a worker's card, then 1, 2, 3, 4, 6 or 8 hours. On an unmarked worker a chip
  also marks them present. Other numbers are typed under Change. It saves to the outbox as before.
- O3 · **Today.** Web `/overview` and the phone owner card show each site's overtime hours for the day,
  approved or not, from `attendance_month_entries`.
- O4 · **Hidden amounts (ADR-089).** Hours are not amounts, so a hidden user still sees hours. Overtime
  pay sits on the wage rows that ADR-089 already hides.

**Consequences.** No migration. A change to the multiplier later is one function,
`wage_overtime_multiplier()`.

## ADR-091 · Labour contractors: a gang in Workforce, a ledger from attendance and cash
**Date:** 2026-12-25 · **Status:** Proposed · **By:** Manish (issue #408)

**Context.** Many sites get workers through a labour contractor. The owner needs the gang's working
days, what it earned, what was paid and what is still owed. ADR-085 gives money to the cash book and
keeps its ledgers append-only.

**Options for what a contractor is.**
- A · A worker with a flag. Payments could reuse advances. But the contractor would sit in attendance
  and headcount, and would need a pay type and a wage rate.
- B · A party (ADR-085). Payments could reuse the party ledger. But its balance is bills minus
  payments, so it would disagree with what attendance says was earned.
- C · A new record in Workforce: a name and an optional phone.

**Decision.**
- L1 · **Option C.** `labour_contractors`, owned by Workforce. No new role. The people who manage
  workers (owner, project manager) manage gangs on the web.
- L2 · **One gang at a time.** `workers.contractor_id`. A worker with none is paid directly.
- L3 · **The row keeps the gang.** `attendance_entries` and `worker_advances` store the worker's gang
  when the server saves them. Moving a worker does not move past days. Days saved before the worker
  joined a gang are not counted. A record kept offline takes the gang at the time it arrives.
- L4 · **Earned is computed.** Approved attendance through the wage calculation (day rate, overtime,
  one day per date). It is not stored, so a rate or a correction changes it as it changes wages.
- L5 · **Paid.** Advances to the gang's workers, plus payments to the contractor. A payment is a cash
  book entry written by `apply_cash_entry`, linked to the contractor in an append-only
  `contractor_payments` row owned by Wage Summaries. Cancelling the cash entry restores the balance.
  The cash book tables do not change.
- L6 · **Who sees the ledger.** Owner and accountant, for the sites they can access. A hidden user
  (ADR-089) sees working days and no amounts.
- L7 · **The phone** marks a gang present through the existing attendance outbox. No new sync entity.
  Payments are recorded on the web.

**Consequences.** Wage lines show the gang, so the office does not pay a gang worker directly. A
contractor ledger on the phone, payments from the phone and counting days from before grouping are
not built.

## ADR-092 · SiteSetu parity: nine additions, and add-on modules an owner switches on
**Date:** 2026-12-28 · **Status:** Accepted · **By:** Manish (issue #465)

**Context.** The nine-module list was set for the MVP deadline, and the MVP is finished. Contractors
compare us with SiteSetu, which sells more modules in a clearer structure
(`docs/research/sitesetu-2026-12.md`). Manish picked nine additions. This widens the scope on purpose
and names the limits. No code comes with this decision.

**Decision.**

- N1 · **Core and add-ons.** The nine modules, worker advances, the site cash book and money control are
  the core. They are always on. An add-on is off for every organisation until its owner switches it on.
- N2 · **The nine additions.** Manish owns the new modules until this record says otherwise. Additions to
  the cash book and Materials stay with Nikhil. Table names are the plan. The task that builds an
  addition confirms its columns and publishes its reads in `ARCHITECTURE.md` in the same PR.

| Addition (switch) | Lives in | Tables | Published reads | Who writes | Capture |
| :-- | :-- | :-- | :-- | :-- | :-- |
| Other expenses (`other_expenses`) | Site cash book | `expense_heads`; head, quantity and rate on `cash_entries` | the cash book's views, spend by head | who may record cash (ADR-058); Office entries as in ADR-085 M3 | Phone, offline |
| Material requests (`material_requests`) | Materials | `material_requests` (exists, ADR-063) | request status for the phone, counts by status | a supervisor asks; `can_review_site` decides | Phone, offline; decisions on the web |
| Materials extras (no switch) | Materials | `materials`, `material_transactions`; a voucher table if needed | `material_balances`, `material_alerts` | as Materials today | Phone for stock; vouchers on the web |
| Subcontractors and work orders (`subcontractors`) | New module | `subcontractors`, `work_orders`, `work_entries`, `subcontractor_payments` | subcontractor balance and ledger lines | owner and assigned project manager set up; site recorders add work; owner and assigned accountant pay | Work entries on the phone, offline; the rest on the web |
| Store (`store`) | New module | `store_items`, `store_movements` | stock per item, what is out and with whom | owner and assigned project manager set up; site recorders issue and return | Phone, offline |
| Vehicles and fuel (`vehicles`) | New module | `vehicles`, `vehicle_days`, `fuel_movements` | vehicle days and cost, fuel stock, mileage | owner and assigned project manager set up; site recorders add days and fuel | Phone, offline |
| Team tasks (`team_tasks`) | New module | `tasks`, `task_comments` | tasks with days late, in India time | owner and assigned project manager create; the assignee comments and marks done | Phone, offline for comments and done |
| Company invoice (`company_invoice`) | New module | `client_invoices`, `client_invoice_lines` | invoice totals per site | owner and assigned accountant | Web only |
| Employee documents (`employee_documents`) | Workforce | `worker_documents` and a private bucket | none | owner only, until its own ADR says otherwise | Web only |

- N3 · **Materials extras has no switch.** Minimum stock, sub-items and vouchers change how core stock
  counts. A switch would make a balance depend on a setting.
- N4 · **Where the switch lives.** Identity owns one table, one row per organisation and add-on. Only the
  owner changes it, through one function that checks the caller. Identity publishes
  `module_enabled(org, module)`. No row means off, and so does a caller who is not a member. A core
  module has no switch.
- N5 · **The server refuses writes.** Every write path of an add-on asks `module_enabled`: the insert
  policy, each `SECURITY DEFINER` write function and each sync handler. A refused phone record gets a
  fixed reason and stays on the phone. A retry of a record the server already accepted still succeeds.
- N6 · **Reads stay.** Read policies do not ask the switch. Switching off deletes nothing, so ledgers,
  balances and the owner's export stay right, and switching on brings everything back. The switch is
  not a privacy control. Roles, sites and `can_see_amounts` still decide who reads what.
- N7 · **The screens hide it.** Web leaves a switched-off module out of menus, tabs and pages. The phone
  pulls the switches, keeps the last answer when a pull fails, and hides a module it has no answer for.
  Settings lists an add-on only once it is built.
- N8 · **Module boundaries.** An add-on may use what a core module publishes. A core module never depends
  on an add-on. One add-on uses another only if an ADR says so. Money paid by any add-on goes through
  `apply_cash_entry`. A rented vehicle's owner and a fuel supplier are parties, and what they are owed
  goes through `apply_party_bill`. Stock still moves only through `apply_material_transaction`.
- N9 · **The rules hold.** Four roles, RLS on every table and view, one writer per table, append-only
  ledgers, whole paise, and field capture that loses nothing on a weak signal (ADR-084).
- N10 · **Structure, in our look.**
  - *Company menu:* dashboard, sites, payment requests, material requests, team and access, daily
    reports, edit review, search, export, account and settings.
  - *Site menu,* after a site is picked: dashboard, workers, attendance, parties, materials, cash, then
    the add-ons that are on.
  - *List template:* title, main action, filters, a summary bar, the table, then export.
  - *Person page:* one page per worker, contractor, party or subcontractor, with a summary and tabs.
  - A role sees only its own links. We keep our colours, Hindi and phone speed, and do not copy
    SiteSetu's 82 permissions.
- N11 · **Company invoice** covers GST lines, totals and credit notes. It is not e-invoicing, accounting
  or tax filing. Its GST rules need a short ADR when it is built.
- N12 · **Employee documents and DPDP.** Aadhaar, PAN and bank proof are the most sensitive data we would
  hold. No table, bucket or screen is built until a separate ADR is Accepted, `/security-review` has run
  on the design and its findings are closed. That ADR must settle:
  - the purpose of each document, and refusing any document without one;
  - the worker's recorded consent, and how it is withdrawn;
  - who may see a file (owner only by default) and how each view is recorded;
  - numbers stored masked, last four digits only, and never in logs or `audit_log`;
  - retention, and deletion of file and row when a worker is erased or a tenant closes;
  - the export, the phone (no copy on the device) and what we do after a breach.
- N13 · **Parked.** Transportation, Payroll (PF, ESIC, TDS), Performance, Member login and Office assets.
  Procurement, BOQ, Property Sales and a general Approvals engine stay out too. Each needs its own ADR.

**What this replaces.** ADR-085 M10 parked vehicles, fuel, store, GST invoices, team tasks and worker
document storage. Those are now in scope as above. Performance, increments and transport stay parked.
ADR-063 stands: approving a request still moves no stock.

**Rejected.** Per-user module permissions (four roles are enough), one switch per site (an owner thinks
in modules, not a grid), switches in environment variables (the same for every organisation), and hiding
old rows by RLS when a module is off (ledgers would stop adding up).

**Consequences.** Every add-on write path must ask the switch, and its tests must prove it. Owners see no
change until they switch something on. There is more to maintain, so each addition ships alone.

## ADR-093 · Names of who entered a money record
**Date:** 2026-12-28 · **Status:** Accepted · **By:** Manish (issue #468)

**Context.** Money lists show "Entered by" (ADR-092 N10). `org_member_names` (ADR-044) is for owners
and project managers only, so an accountant or a supervisor cannot read a colleague's name.

**Decision.** `member_names_for_ids(p_org_id, p_user_ids)` returns the id and name of the asked members,
and nothing else. The caller must pass `can_view_wages` for the organisation or `can_record_on_site` for
one of its sites. It is `SECURITY DEFINER`, owned by Identity & Access.

**Rejected.** Widening `org_member_names`: it lists everyone with their role. Opening `profiles`: it
holds phone numbers (ADR-006).

## ADR-094 · Company invoice: the GST choices
**Date:** 2026-12-29 · **Status:** Accepted · **By:** Manish (issue #482)

**Context.** A contractor bills the client for a site (ADR-092, add-on `company_invoice`). The GST rules
must be fixed before an invoice is numbered, because an issued invoice cannot be changed.

**Decision.**
- **Which tax.** The site's state is the place of supply. The same state as the seller's gives CGST and
  SGST, another state gives IGST.
- **GSTIN.** The seller's is needed to issue. A GSTIN must start with its state's code.
- **Rate.** One GST rate per invoice, 18% unless changed. Each line has a SAC code, 9954 unless changed.
- **Rounding.** Tax is kept to the paisa. The total is rounded to the rupee and the difference is shown as
  "Round off". The database does the sums.
- **Numbering.** A number is given at issue, never to a draft: `INV/2026-27/0001` and `CN/2026-27/0001`,
  per organisation and financial year (April to March), with no gaps.
- **Corrections.** An issued invoice never changes. A credit note corrects it, with its parties, states and
  rate. The credit notes of an invoice cannot add up to more than its taxable value.
- **Who.** The owner, and the site's accountant. Someone amounts are hidden from can neither see nor make
  an invoice.
- **Parties.** Seller and client details are saved on each invoice and filled from the last one, so
  organisation and site records do not change.
- **PDF.** The browser's print dialog, "Save as PDF".

**Left out.** E-invoicing (no IRN or QR code), TDS, reverse charge, a separate UTGST label, and linking a
payment to an invoice. The product does not claim to file or report anything to the GST system.

**Rejected.** A PDF library: the print page already gives a PDF. A client master table: one more screen
for details that repeat from the last invoice.

## ADR-095 · Employee documents: what we hold, who sees it, when it goes

**Status:** Accepted · **Date:** 30 Dec 2026 · **Modules:** Workforce · **Issue:** #483

**Context.** ADR-092 N12 allows worker documents only after this record and a security review. Aadhaar,
PAN and bank proof are the most sensitive data we hold (DPDP).

**Decision.**
- E1 · **Purpose.** Three kinds, each with one purpose: `aadhaar` (identify the worker), `pan` (tax
  records for payments to the worker), `bank_proof` (pay the worker's bank account). No other kind.
- E2 · **Consent.** A file is refused unless the owner records that the worker agreed. The row keeps
  the time and who recorded it. Withdrawing consent means deleting the document.
- E3 · **Who.** Only the owner uploads, views and deletes. No other role reads the row or the file.
- E4 · **Views are recorded.** `open_worker_document()` writes a row to `worker_document_views`, and
  Storage serves a file only to the person who opened it in the last 60 seconds, and only as a
  signed-in download or delete. Signed links and copies are refused, because they would outlive the
  record.
- E5 · **Numbers.** Only the last four characters are stored, and they are optional. They never reach
  `audit_log`. The photo may show the full number, so the screen asks for a masked Aadhaar.
- E6 · **Files.** JPG, PNG or WebP, up to 4 MB, one per worker and kind. A replacement is a delete and
  a new upload. Web only: nothing is kept on the phone, and no export includes the document files (the data export lists the
  records).
- E7 · **Retention.** A document is kept until the owner deletes it, the worker is erased or the
  organisation closes. An inactive worker keeps documents: they may return, and wage disputes need them.
- E8 · **Deletion.** The file is removed through Storage first, then the row. `anonymize_worker()` is
  refused while documents remain, so a project manager asks the owner. A closed organisation is purged
  only after its files are gone.
- E9 · **Switch off** (`employee_documents`) stops uploads. The owner can still view and delete.
- E10 · **Breach.** Switch the add-on off, stop the access route, list the affected workers from
  `worker_document_views` and tell them and the Data Protection Board (docs/SECURITY.md).

**Rejected.** Full numbers in text (we do not need them), project manager or accountant access (no
need yet), editing a document in place (hides what was there), automatic deletion when a worker is
marked inactive (needs a service key to remove files).

**Consequences.** Files are encrypted by the provider but readable to whoever runs the hosted project.
Within those 60 seconds the owner can download more than once. A lawyer has not reviewed this record.
