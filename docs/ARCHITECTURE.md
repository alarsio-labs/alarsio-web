# Architecture

The full document with diagrams is `docs/reference/alarsio-technical-design.pdf`.
**This file is the working reference** — the rules you check against daily.

## Shape

One deployment, one PostgreSQL database, one monorepo. Nine core modules, plus the add-ons in ADR-092.
No message queue, no event bus, no second service.

```
apps/web (Next.js)  ─┐
                     ├─► Supabase: Postgres + RLS + Auth + Storage
apps/mobile (Expo)  ─┘    every request runs as the signed-in user
```

## The nine modules

| Module | Owns these tables | Depends on |
| :-- | :-- | :-- |
| **Identity & Access** | `organizations`, `profiles`, `memberships`, `invites`, `org_modules` (ADR-092) | — |
| **Sites** | `sites`, `site_assignments` | Identity |
| **Workforce** | `workers`, `worker_site_assignments`, `worker_wage_rates`, `labour_contractors` (ADR-091), `worker_documents` and `worker_document_views` (add-on, ADR-095) | Identity, Sites |
| **Attendance & Site Presence** | `site_visits`, `attendance_days`, `attendance_entries`, `attendance_corrections` | Sites, Workforce |
| **Daily Reporting** | `daily_reports`, `daily_report_revisions`, `report_photos`, `site_work_items` (ADR-086) | Sites, Attendance |
| **Materials & Inventory** | `materials`, `material_transactions`, `material_requests` (ADR-063), `material_request_photos`, `material_request_receipts` (#476) | Sites |
| **Store** (add-on, ADR-092, #479) | `store_items`, `store_movements` | Sites, Workforce (optional worker id) |
| **Subcontractors** (add-on, ADR-092, #478) | `subcontractors`, `work_orders`, `work_order_rates`, `work_entries`, `work_entry_photos`, `subcontractor_payments` | Sites, Site cash book (`apply_cash_entry`) |
| **Vehicles and fuel** (add-on, ADR-092, #480) | `vehicles`, `vehicle_rates`, `vehicle_days`, `fuel_movements` | Sites, Site cash book (`apply_party_bill`, parties) |
| **Team tasks** (add-on, ADR-092, #481) | `tasks`, `task_comments`, `task_photos` | Identity (members, `notify_users`), Sites |
| **Company invoice** (add-on, ADR-092, ADR-094, #482) | `client_invoices`, `client_invoice_lines` | Identity (roles, hidden amounts), Sites |
| **Wage Summaries** | `wage_periods`, `wage_lines`, `wage_line_days`, `wage_adjustments`, `wage_period_reopens` (ADR-035), `contractor_payments` (ADR-091) | Identity, Sites, Attendance, Workforce, Worker advances (read only) |
| **Offline Sync** *(platform)* | device SQLite outbox and read-only mirrors | Attendance, Reporting, Materials; reads Sites, Materials, Workforce and Attendance views for the mirrors, and the advances view `worker_advance_lines` (ADR-054) |
| **Audit, Retention & Guards** *(platform)* | `audit_log`, `purge_log`, `rate_limit_counters`, `staff_members` (ADR-052), `edit_reviews` (ADR-087) | Identity |

Dependencies point **downward** only. Identity → Sites → field capture → wages.
A new arrow pointing up is a decision, not a shortcut.

## Add-on modules (ADR-092)

Only the switches, Material requests, Other expenses, Store, Subcontractors, Vehicles and fuel, Team tasks and Company invoice are built so far. Off for every organisation until its owner switches it on. Other expenses extends the Site cash book,
Material requests extends Materials, and Employee documents extends Workforce. Subcontractors, Store,
Vehicles and fuel, Team tasks and Company invoice are new modules. Tables and writers are in ADR-092 N2.

- An add-on may use what a core module publishes. A core module never depends on an add-on, and one
  add-on uses another only if an ADR says so.
- Every write path of an add-on asks Identity's switch: insert policies, write functions and sync
  handlers. Read policies do not, so switching off loses no data.

## Public surface — what each module publishes

**Anything not listed here is private.** If you need something that is not on this
list, publish it deliberately and add it here in the same PR.

| Module | Functions others may call | Views others may read |
| :-- | :-- | :-- |
| Identity & Access | `is_org_member` · `is_org_owner` · `has_site_access` · `can_manage_sites` (org level) · `can_manage_site` (one site; ADR-061) · `can_record_on_site` · `can_review_site` · `can_view_wages` · `create_organization` · `create_invite` · `accept_invite` · `revoke_invite` · `resend_invite` · `change_member_role` · `remove_member` · `set_module_enabled(org, module, enabled)` (owner only) · `module_enabled(org, module)` (every write path of an add-on asks it; ADR-092) · `org_member_names` · `member_names_for_ids(org, ids)` (names for "Entered by"; money readers only; ADR-093) · `org_pending_invites(org)` (who was invited and has not joined; owner and project manager) · `set_hide_amounts(org, user, hidden)` (owner only) · `can_see_amounts(org)` (every money read asks it; ADR-089) | — |
| Sites | `archive_site` · `set_backdate_limit(site, user, days)` (owner only; the one writer of `site_assignments.backdate_limit_days`) · `check_backdate_limit(site, record_date, saved_on)` (raises `PS410`; the write functions of other modules call it; ADR-085 M5) · `review_site` (owner approves or rejects a new site; ADR-062) | `site_timeline` (not built yet) · `site_geofence` · `site_directory` (name and status only; ADR-025) · `site_details` (the full site record, for the offline mirror; ADR-028) |
| Workforce | `import_workers(org, rows)` · `anonymize_worker` · `open_worker_document` · `delete_worker_document` (owner only, ADR-095) · `worker_rate_on` | `worker_effective_rates` · `worker_roster` (with each worker's contractor, ADR-091) · select on `labour_contractors` · `worker_pay_basis` (one row per worker: id, org, code, name, pay type; for Wage Summaries, ADR-035) |
| Attendance | `attendance_local_date(ts)` (the Asia/Kolkata day of a timestamp; `apply_worker_advance` uses it for the roster check) · `mark_all_present(site, date)` · `review_attendance_day(day_id, approve, reason)` · `review_attendance_correction(correction_id, approve, reason)` (both `SECURITY DEFINER`, `can_review_site`, and refuse a day the caller recorded or a correction they proposed; ADR-030, ADR-040) · `sync_site_visits` · `sync_attendance_days` · `sync_attendance_entries` · `sync_attendance_corrections` (sync handlers; ADR-033) | `approved_attendance_days` (one row per entry of an approved day, corrections applied, `entry_id` last as the key the phone's mirror pages by; owner and accountant read every site of their org, a project manager only assigned sites; ADR-032, ADR-049, ADR-061) · `attendance_month_entries` (one row per entry the caller can see, with its day's status and note; the phone's month mirror pages it by `entry_id`; ADR-053) · `site_exceptions` (what needs a reviewer's look, no coordinates; ADR-032) |
| Daily Reporting | `review_daily_report(report_id, note)` · `send_back_daily_report(report_id, reason)` (both `SECURITY DEFINER`, `can_review_site`, never the author; ADR-042) · `sync_daily_reports` · `sync_report_photos` (sync handlers) | `daily_report_status` · `site_work_progress` (per work item: target, done, daily quantity needed, behind; ADR-086) · select on `daily_report_revisions` (RLS as the report; the edit review queue reads the values before an edit, ADR-087) |
| Materials | `apply_material_transaction` · `sync_material_transactions` (sync handler) · `review_material_request(request, decision, reason)` (`SECURITY DEFINER`, `can_review_site`; ADR-063) · `apply_material_voucher` · `cancel_material_voucher` (`SECURITY DEFINER`, `can_review_site` on every site involved; #477) · `sync_material_requests` · `sync_material_request_photos` · `sync_material_request_receipts` (sync handlers) | `material_balances` · `material_alerts` · `material_used_days` · `material_request_counts` (the site dashboard) · `material_vouchers` (read under its RLS) |
| Store | `apply_store_movement` (`SECURITY DEFINER`; add and adjust need `can_review_site`, issue and return need `can_record_on_site`; asks `module_enabled`) · `sync_store_movements` (sync handler) | `store_stock` · `store_out` (`security_invoker`) |
| Subcontractors | `apply_work_order` (`can_review_site`) · `apply_work_entry` (`can_record_on_site` or `can_review_site`; a reversal cancels) · `record_subcontractor_payment` (`can_view_wages` with amounts shown; writes an office cash entry through `apply_cash_entry`) · `sync_work_entries` · `sync_work_entry_photos` (sync handlers). All are `SECURITY DEFINER` and ask `module_enabled` | `work_order_progress` (ordered and done; rate and total only for those who may see them) · `work_entry_lines` · `subcontractor_payment_lines` · `subcontractor_balances` (billed, paid, balance; `can_view_wages` with amounts shown). All are `security_invoker` |
| Vehicles and fuel | `apply_vehicle` (`can_review_site`) · `apply_vehicle_day` · `apply_fuel_movement` (`can_record_on_site`, or `can_view_wages` with site access; a reversal cancels, also by `can_review_site`; a rented day and a fuel purchase write the party's bill under the same id through `apply_party_bill`) · `sync_vehicle_days` · `sync_fuel_movements` (sync handlers). All are `SECURITY DEFINER` and ask `module_enabled` | `vehicle_summary` · `vehicle_day_lines` · `fuel_lines` · `fuel_stock` (litres in, out and in stock per site; it may go below zero). All are `security_invoker`; rates are in `vehicle_rates`, hidden with amounts |
| Team tasks | `create_task` (`can_review_site`; assigns to someone who can open the site, and notifies them) · `add_task_comment` · `complete_task` (the assignee, or `can_review_site`) · `sync_task_comments` · `sync_task_completions` · `sync_task_photos` (sync handlers). All writes ask `module_enabled` | `task_list` (`security_invoker`; days late and the Overdue, Due today, Upcoming or Done bucket, on India's date) · select on `task_comments` and `task_photos` (whoever reads the task) |
| Company invoice | `save_client_invoice` (a draft invoice or credit note) · `issue_client_invoice` (numbers and locks it). Both are `SECURITY DEFINER`, need `can_invoice_site` (`can_view_wages`, amounts shown, site access) and ask `module_enabled` | `can_invoice_site` · select on `client_invoices` and `client_invoice_lines` (the same check) |
| Worker advances (proposed, #237 and #239; not one of the nine until the team agrees) | `apply_worker_advance` (`SECURITY DEFINER`; `can_view_wages` or `can_record_on_site`; ADR-054) · `sync_worker_advances` (sync handler, `SECURITY INVOKER`) | `worker_advance_totals` (per worker and month) · `worker_advance_lines` (one row per advance or reversal, for a period that is not a month and for the phone mirror). The owner reads all, an accountant or supervisor only their assigned sites (ADR-054, ADR-061) |
| Site cash book (proposed, #258; not one of the nine until the team agrees) | `apply_cash_entry` (`SECURITY DEFINER`; `can_view_wages` or `can_record_on_site`; ADR-058; an `office` entry, paid by the office and not moving the site's box, needs `can_view_wages` plus site access; ADR-085) · `sync_cash_entries` (sync handler, `SECURITY INVOKER`) · `apply_party` · `apply_party_bill` (`SECURITY DEFINER`; the same caller check as `apply_cash_entry`, a party's bill needs a party of the site's organisation; a bill is cancelled only by the person who recorded it or by the office, owner or accountant of the site; ADR-085) · `sync_parties` · `sync_party_entries` (sync handlers) · `review_payment_request` (paid or declined) · `undo_payment_request` (`SECURITY DEFINER`; the owner or an accountant of the site; paid writes one cash entry, tagged office unless the reviewer, owner or accountant of the site, chooses site, and one party payment, in one transaction; a payment above what the party is owed is refused) · `sync_payment_requests` (sync handler; a supervisor of the site asks) · `sync_money_photos` (sync handler; a photo of your own bill or payment request, at most 3; ADR-088) · `my_payment_request(id)` · `my_money_record(id)` (the caller's own record for the two handlers above, whatever they may read; ADR-089) | `add_expense_head` (owner only; refused while Other expenses is off; ADR-092) · an expense is a cash entry with a head, written by `apply_cash_entry` like any other · select on `expense_heads` (any member) · `cash_book_totals` (per site and month: in, out, advances paid, site entries only; reads advances through `worker_advance_lines`) · `cash_book_days` (the same per site and day, so a week can cross a month; ADR-083 T5) · select on `cash_entries` (same RLS: the owner all, an accountant or supervisor their assigned sites; ADR-061) · `party_balances` (per party and site: credit, debit, balance, net of reversals; ADR-085) · select on `parties` (any member of the organisation) and `party_entries` (same RLS as `cash_entries`) · select on the view `payment_request_status` (RLS of `payment_requests`; cash that paid a request is cancelled only by `undo_payment_request`) · select on `money_photos` and the `money-photos` files (whoever can read the bill or request; a user whose amounts are hidden keeps the photos they took, ADR-089) |
| Wage Summaries | `calculate_wage_period(period_id)` · `lock_wage_period(period_id)` · `reopen_wage_period(period_id, reason)` (owner only) · `wage_period_attendance_changes(period_id)` (all `SECURITY DEFINER`; `can_view_wages`, and `is_org_owner` for reopen; ADR-035) · `record_contractor_payment` (writes the cash entry through `apply_cash_entry`) · `contractor_ledger(org)` (ADR-091) | `wage_summary` · `wage_summary_by_site` (owner and accountant only; ADR-035) · `contractor_payment_lines` (ADR-091) |
| Offline Sync | `sync_push(batch)` · types `sync_verdict` and `sync_result`, which every handler returns | — |
| Audit & Guards | `write_audit` · `enforce_rate_limit(key, limit, window)` · `is_staff()` · `staff_org_usage()` (both `SECURITY DEFINER`; staff only; ADR-052) | — |

### Money control public surface (proposed, ADR-085)

| Owner | Functions others may call | Views others may read |
| :-- | :-- | :-- |
| Site cash book (Nikhil) | `apply_cash_entry` gains `p_source` (`site` or `office`). `sync_cash_entries` keeps Site capture. `apply_party` and `apply_party_bill` record suppliers, bills and bill reversals. `sync_parties`, `sync_party_entries`, `sync_payment_requests` and `sync_money_photos` handle phone writes. `review_payment_request` and `undo_payment_request` are for the owner or assigned accountant. | `cash_book_totals` and `cash_book_days` count Site entries and site advances. `cash_book_heads` gives all-time money per site, source and head (expense head, category or advance), for the company dashboard. `party_balances` gives credit, debit and balance per supplier and site. `party_directory`, `party_ledger_lines` and `payment_request_status` are for phone pulls. All are `security_invoker` over RLS. Cash book clients can read `cash_entries` under RLS. |
| Identity & Access (Manish) | `set_hide_amounts` and `can_see_amounts` hide rates and amounts per user (ADR-089). Named server checks limit back-date edits per user and site (`site_assignments.backdate_limit_days`, ADR-085 M5). | — |
| Audit, Retention & Guards (Anuradha) | Owner marks an audit event Checked (an insert into `edit_reviews` under RLS). | `edit_events` (the audit events that are edits) and `edit_review_queue` (each with its check), both `security_invoker` over `audit_log` and `edit_reviews`, so owner only (ADR-087). |
| Daily Reporting (Anuradha) | `sync_daily_reports` carries work quantities through the DPR revision flow. | DPR work item progress and report status for owner Today. |

## The five ways modules may talk

Nothing else is permitted.

1. **Permission check** — an RLS policy calls a named predicate from Identity
2. **Named function** — one module calls a function another publishes
3. **Database trigger** — a write in one module causes a write in another
4. **Published view** — one module reads another only through a view
5. **Foreign key** — a row points at a row owned by another module

## Authorization

Row Level Security is the boundary. It runs inside PostgreSQL, so web, mobile and
any future client get the same answer.

```
signed-in user → auth.uid() → RLS policy on the table → named predicate → rows
```

**Four roles:** `owner`, `project_manager`, `supervisor`, `accountant`.

- A `supervisor`, `project_manager` and `accountant` see only assigned sites; an `owner` sees all (ADR-061)
- A `supervisor` sees no wage data
- A `project_manager` reviews work and manages the sites they are assigned to, but cannot read wage amounts
- An `accountant` may **lock** a wage period but never **reopen** one; wage periods stay organisation-wide, advances and cash follow site assignment
- Only an `owner` may reopen a locked period

Privileged writes go through narrow `SECURITY DEFINER` functions that check the
caller themselves. **The service-role key is used nowhere in application code.**

Identity publishes `prepare_my_account_deletion` and `delete_my_account` for the
phone's verified password flow (ADR-069). Identity calls Audit & Guards'
restricted `clear_my_staff_access` during the final transaction.

Attendance uses Workforce's `worker_was_rostered` for historical write
validation. The invoker function reads the caller's visible assignment rows
and returns only a boolean. Mark-all uses Workforce's
`active_worker_ids_for_capture` to read only active worker IDs on the requested
site and date after the capture check. Current roster contact access has a
separate lookback window (ADR-069).

## Offline sync

Every field write lands on the device first.

```
capture → local SQLite → outbox row (entity, record_id) → sync_push → verdict
```

`sync_push` returns a verdict **per record**, not one per batch:
`accepted` · `conflict` · `rejected` · `retryable_error`

Guarantees:
- A repeated push creates no duplicate
- One bad record does not block the rest of its batch
- The app never shows "submitted" before the server confirms
- A stale device cannot overwrite an approved day
- On a shared phone, a record is sent only under the session of the user who saved it (ADR-020)

`sync_push` is a **thin router**. It validates the envelope and delegates to the
owning module. No business logic lives there — logic placed there runs only on
phones.

Each record goes to its owning module's **handler**, one per table
(#13, ADR-014):

```
public.sync_<table>(p_record_id uuid, p_payload jsonb) returns sync_result
```

A handler is `SECURITY INVOKER`, so it writes under the caller's RLS. It decides
replay (`accepted`) against `conflict` for its own records. The module that owns
the table publishes the handler and lists it in its row of the public surface above.

A module may also hand the engine an `afterRun` hook, called after each push for the engine's user. Daily Reporting uses
it to upload report-photo files once their metadata is accepted (ADR-037). The engine stays ignorant of what the hook does.

The phone also **pulls** what the signed-in user may see (sites, material
balances, today's roster, the last 7 days of approved attendance days, this and last month's advances) into read-only mirrors, through published views only,
replaced whole on each pull and readable only by that user (ADR-023).
The sites mirror carries each site's `org_id`, which every Attendance payload names (ADR-034).
The approved-days mirror reads Attendance's `approved_attendance_days` and tells the register a day is approved before any edit (ADR-049).
The report-status mirror holds the author's own reports of the last 14 days, with their text (ADR-051, ADR-057): where the outbox holds no record for a site and day, the phone shows this copy, and a save reuses its id. A row with no content is "not known", never an empty report.
The work-item mirror holds the items of the phone's sites from `site_work_progress`, so quantities are entered with no signal (ADR-086); a closed item is shown only on a report that already has a quantity for it. It is optional like the month mirror.
The advances mirror holds this and last month's rows of the view `worker_advance_lines`, read under RLS, so an advance recorded on the web shows on the phone (ADR-054). It is optional like the month mirror: if it fails, the old rows stay.
On the phone, one module reads another's outbox records only through a function the owner publishes in its own
folder: Daily Reporting pre-fills a report's headcount through Attendance's `readHeadcount` (ADR-038).

## Data export

The one read that crosses every module (ADR-026). An owner downloads their
organisation's data from `/export`: every table except `purge_log` and
`rate_limit_counters`, read **as the owner**, so RLS decides every row. It is a named
exception to rule 4 below: read-only, owner-only, and kept in
`apps/web/src/lib/export/`. A new table or column must be added to
`apps/web/src/lib/export/tables.ts` (or exempted with an ADR); a test fails until it is.

## Staff usage

The second read that crosses every module and every organisation (ADR-052). A member of
our team sees, at `/staff/usage`, how each organisation uses Alarsio: counts and dates only,
never a name, email or phone. `staff_org_usage()` is `SECURITY DEFINER` and raises `42501`
unless the caller is in `staff_members`, an allowlist that no client can read or write and
that is filled by hand in the SQL editor. It is a named exception to rule 4 below
(read-only, staff-only, counts-only), it adds no role, and no existing policy changes.
`staff_members` is exempt from the audit-coverage and export guards (ADR-052 S6).

## What is deliberately not here

Procurement · Projects and BOQ · Property Sales ·
Financial Reporting · Punch List · Notifications

Push notifications for two events are now in scope (ADR-075): a token list on `profiles`, one private `notify_users()` function. No Notifications module, table or inbox is.

Site approval is now in scope (ADR-062): a status on `sites` and `review_site()`. A general Approvals engine stays post-MVP.

Material requests are now in scope (ADR-063): `material_requests` in Materials and `review_material_request()`, with a photo table and a receipt link (#476). The link leaves the stock ledger unchanged. The request covers quantities and a decision. Supplier bills and payments belong to the Site cash book (proposed, ADR-085). Only `apply_material_transaction` moves stock.

The rest are post-MVP. **No MVP module may reference one.** If your design needs one,
the design is wrong for this release — raise it in `docs/DECISIONS.md`.

## Rules

1. One writer per table. To change another module's data, call its function.
2. No core module may call, join to, or read an add-on (ADR-092) or a module from a later release.
3. Ledgers stay append-only. Corrections are new rows.
4. Read another module only through a published view, and keep it `security_invoker`.
5. Keep `sync_push` a thin router.
6. Name every permission check. No policy compares a role inline.
7. Add a role only when a user cannot do their job without it. The MVP has four.
8. Constraints go in with the table, not after the bug.
