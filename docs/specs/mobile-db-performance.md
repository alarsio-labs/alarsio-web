# Spec: faster phone database reads (audit M1 to M4)

**Status:** Approved by Manish (6 Dec 2026), with the recommended answers to the three questions below. Nikhil reviews the PR. Source: [performance audit](../audit/performance-2026-12.md), findings M1 to M4.
**Module:** Offline Sync (Nikhil): `sync/outbox.ts`, `db/migrations.ts`, `today/read-today.ts`. No server change, no new table, no new role.

## Problem
Every capture screen reads the outbox with `json_extract(payload,'$.site_id')`, so SQLite scans the user's rows of that entity and parses JSON for each. `synced` rows are never deleted, so the scan grows for ever. The Today screen repeats this for every site, every 3 seconds (`readToday` makes three calls per site: visits, register and report. The register call alone runs 6 queries).

## Change 1 (M2 and M4): one migration, version 18
- `alter table outbox add column site_id text check (site_id is null or length(site_id) = 36)`.
- Backfill once: `update outbox set site_id = lower(json_extract(payload,'$.site_id')) where site_id is null`. Entities with no `site_id` in the payload (material transactions) stay null.
- `create index outbox_author_entity_site_seq on outbox (author_id, entity, site_id, seq)` for reads by site.
- `create index outbox_author_entity_seq on outbox (author_id, entity, seq)` for reads without a site (visits, reports, requests). This is M4.
- `enqueue` writes `site_id` (lower case) on insert and on conflict. `listRecords` filters on the column. The `workerId` and `month` filters stay on the payload: the rows are already narrowed to one site and entity.
- Append only: migration 17 is not touched.

## Change 2 (M3): delete old `synced` rows
Needs a new ADR (proposed ADR-073). It closes the "until a cleanup rule is decided" line in ADR-016.
- New `pruneSynced(db, now)` in `outbox.ts`. It runs once per app start, next to `recoverInterrupted`, never while a push runs.
- Deletes rows with `status = 'synced'` and `updated_at` older than **90 days**. Why 90: the month mirror holds only this month and last month (`pull.ts:567`), so older marks are not shown from either source today. 90 days is longer than the longest two-month window (62 days).
- Never deletes, whatever the age:
  - a visit with no check-out (`site_visits`, `check_out_at` is null): `findOpenVisit` needs it;
  - a draft report (`daily_reports`, payload `status = 'draft'`): the "unfinished reports" list needs it;
  - a `report_photos` row whose file in `report_photo_files` is still `waiting`: the upload query joins to it.
- Rows that are `pending`, `syncing`, `failed`, `conflict` or `rejected` are never deleted.
- A deleted record id is not in the outbox, so no screen can open it to edit. The server keeps the record.
- Trade-off: a visit or draft stuck open for over 90 days stays on the phone until it is finished. This is rare and small.

## Change 3 (M1): `readToday` in a fixed number of queries
Same output as today (`TodayData` does not change). The number of queries no longer depends on the number of sites.
- Visits: one `listRecords('site_visits')` for the user, grouped by `site_id` in memory (the newest rows hold today).
- Reports: one `readReports` call (no site), reused for today's report per site and for `listUnfinished`. Today it reads twice.
- Register count per site: one roster read for all sites on the date, one approved-day read, one `attendance_entries` read for the date. `marked` counts roster workers with an entry or an approved mark, the same rule as now. `readRegister` is not changed, since the day screen still uses it.
- `listRecords` gets an optional `date` filter on `attendance_date`.

## What it must not do
- Read another user's rows (ADR-020): every query keeps `author_id`.
- Change what any screen shows, or any server call. The per-site stores stay as they are.
- Delete a row that is not `synced`.

## Tests (when built)
- Migration 18 on a database with rows from version 17: `site_id` is filled for rows with a site and null for the rest; both indexes exist.
- `explain query plan` for a read by site names `outbox_author_entity_site_seq`; a read without a site names `outbox_author_entity_seq`.
- `listRecords` with a site returns the same rows as before for a mixed fixture; a site id in upper case still matches.
- `pruneSynced`: deletes a 91-day `synced` row; keeps an 89-day one; keeps an old open visit, an old draft and a `waiting` photo row; keeps every non-`synced` status at any age; a second run deletes nothing.
- `readToday` equals the per-site stores (`listVisits`, `readRegister`, `findReport`, `listUnfinished`) for 3 sites with entries, approved days, a draft and an open visit.
- Query count of `readToday` is the same for 1 site and for 10 sites (a counting wrapper around the test database).

## Build order (three small PRs)
1. Migration 18 with `enqueue` and `listRecords` (M2, M4).
2. ADR-073 and `pruneSynced` (M3).
3. `readToday` (M1).

## Not measured, not in scope
- No timing was taken on a phone. Acceptance uses query counts and query plans, not seconds.
- The register still parses up to 3000 entry payloads for one site. An `attendance_date` column would remove that. Left for a later spec if timing shows it matters.

## Decisions
1. 90 days is the keep period.
2. An open visit or a draft older than 90 days is kept.
3. `site_id` is stored in lower case and compared in lower case.
