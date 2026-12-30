# Decision index

One line per ADR in `docs/DECISIONS.md`: read this, then only the ADRs the issue cites.
Add a line here in the same PR that adds the ADR. `pnpm preflight` fails when a heading
in `DECISIONS.md` has no line here, or the status differs. The module column is a
judgment, not a field in the ADR; "Platform" means it spans the repo.

ADR-034 is used twice (Sites web, and Attendance on the phone). Both are listed as written.

| ADR | Title | Status | Module |
| :-- | :-- | :-- | :-- |
| ADR-001 | Monorepo with Turborepo | Accepted | Platform |
| ADR-002 | Supabase, with RLS as the authorization boundary | Accepted | Platform |
| ADR-003 | Four roles, not seven | Accepted | Identity & Access |
| ADR-004 | Email sign-in first, phone OTP later | Accepted | Identity & Access |
| ADR-005 | Rebuild rather than port | Accepted | Platform |
| ADR-006 | Identity schema: enum role, org bootstrap function, owner-only writes | Proposed | Identity & Access |
| ADR-007 | Sites schema, and Identity's predicates reading Sites | Proposed | Sites |
| ADR-008 | audit_log shape, and write_audit() as the only writer | Proposed | Audit, Retention & Guards |
| ADR-009 | sync_push verdicts, and what the phone shows for each | Proposed | Offline Sync |
| ADR-010 | Mobile shell: device database behind an interface, tested on sql.js | Proposed | Offline Sync |
| ADR-011 | Workforce schema: split wage rates, append-only, anonymize instead of delete | Accepted | Workforce |
| ADR-012 | Audit guards: owner-only read, per-user rate limit, 3-year retention floor | Proposed | Audit, Retention & Guards |
| ADR-013 | Daily reports: draft, submit, edit with history, review is final | Proposed | Daily Reporting |
| ADR-014 | sync_push envelope, handler contract and failure rules | Proposed | Offline Sync |
| ADR-015 | Materials: fixed units, a unit that never changes, warn on negative stock | Proposed | Materials & Inventory |
| ADR-016 | The device outbox: one row per record, dirty edits, backoff, recovery | Proposed | Offline Sync |
| ADR-017 | The stock ledger: one writer, replay before permission, warn-only alerts | Proposed | Materials & Inventory |
| ADR-018 | The sync sender: transport seam, signed-in only, one run at a time | Proposed | Offline Sync |
| ADR-019 | Invites: link grants access, 72-hour expiry, owners may invite owners | Accepted | Identity & Access |
| ADR-020 | Outbox rows belong to their author; only that user's session sends them | Proposed | Offline Sync |
| ADR-021 | Attendance capture: one visit row, geofence in the database, days keyed by site and date | Proposed | Attendance & Site Presence |
| ADR-022 | Daily Reporting sync handlers: update in place, replay before permission | Proposed | Daily Reporting |
| ADR-023 | Pull: full refresh into mirrors owned by one user, through published views only | Proposed | Offline Sync |
| ADR-024 | Schema guards: the non-negotiables are checked in CI, test-only | Proposed | Audit, Retention & Guards |
| ADR-025 | Web review of daily reports: site names through a Sites view, no author names, no new write | Proposed | Daily Reporting |
| ADR-026 | Owner data export: every table read under the owner's RLS, one ZIP of CSVs | Proposed | Audit, Retention & Guards |
| ADR-027 | Worker import: the file is read in the browser, with read-excel-file | Accepted | Workforce |
| ADR-028 | Sites publishes site_details, the full site record for the offline mirror | Proposed | Sites |
| ADR-029 | Sync status belongs to one user, and never says more than it has read | Proposed | Offline Sync |
| ADR-030 | Attendance corrections, day review and the approved-day lock | Proposed | Attendance & Site Presence |
| ADR-031 | Mobile sign-in: one gate in the layout, offline-safe session, no sign-up on the phone | Accepted | Identity & Access |
| ADR-032 | Attendance publishes approved days and site exceptions; wage readers see every approved day | Proposed | Attendance & Site Presence |
| ADR-033 | Attendance sync handlers: replay before permission, the lock answered in the handler | Proposed | Attendance & Site Presence |
| ADR-034 | Sites web, part 1: list, create, edit, status and archive, with no new database surface | Proposed | Sites |
| ADR-034 | Attendance on the phone, PR 1: check in and out, offline, with the location read on the tap | Proposed | Attendance & Site Presence |
| ADR-035 | Wage Summaries: a snapshot per period, one day per worker per date, locked means frozen | Proposed | Wage Summaries |
| ADR-036 | Daily report on the phone, PR 1: drafts and submits through the outbox, a reason for every change after submit | Proposed | Daily Reporting |
| ADR-037 | Report photos on the phone: compress to JPEG, metadata through the outbox, the file after it is accepted | Proposed | Daily Reporting |
| ADR-038 | Daily report headcount pre-filled from the day's attendance on the phone | Proposed | Daily Reporting |
| ADR-039 | Web review of attendance: one list, one detail page, no new write, and a self-review gap the database does not close | Proposed | Attendance & Site Presence |
| ADR-040 | Nobody reviews a day they recorded or a correction they proposed, checked in the review functions | Proposed | Attendance & Site Presence |
| ADR-041 | The owner's overview: every site for one day, from published views only | Proposed | Daily Reporting |
| ADR-042 | A manager sends a daily report back with a reason; the author resubmits it with one | Proposed | Daily Reporting |
| ADR-043 | The overview reads a sent-back report as filed, and fails on a row it cannot read | Proposed | Daily Reporting |
| ADR-044 | Identity publishes org_member_names(): names and roles for managers, as a function | Proposed | Identity & Access |
| ADR-045 | Preflight: local checks and only the gates the changed files need | Proposed | Platform |
| ADR-046 | Sites web, part 2: assign and remove supervisors through the existing grants, names through org_member_names | Proposed | Sites |
| ADR-047 | Materials on the phone: record a movement offline, and show an estimate beside the server balance | Proposed | Materials & Inventory |
| ADR-048 | Attendance on the phone, PR 2: the day register, offline, with the approved day learned from the server's answer | Proposed | Attendance & Site Presence |
| ADR-049 | The phone holds a mirror of approved attendance days, paged by an entry id the view now publishes | Proposed | Offline Sync |
| ADR-050 | The phone's role gate: supervisors and project managers capture, owners and accountants go to the web | Accepted | Identity & Access |
| ADR-051 | The phone holds its author's report statuses, so a send-back reaches the supervisor | Proposed | Offline Sync |
| ADR-052 | Staff usage: a database allowlist, two definer functions, counts only | Proposed | Audit, Retention & Guards |
| ADR-053 | The phone holds a mirror of the last two months of attendance entries, for a worker's month screen | Proposed | Offline Sync |
| ADR-054 | Worker advances: an append-only ledger, written through one function, readable by owner, accountant and the site's supervisor | Proposed | Worker advances (Nikhil) |
| ADR-055 | A new worker gets the next code automatically: a trigger fills W001, W002, … | Proposed | Workforce |
| ADR-056 | A worker needs a phone: required in the forms and for a new import row, not by a table check | Proposed | Workforce |
| ADR-057 | The phone mirrors its author's report text, so a web edit or another device shows | Proposed | Daily Reporting |
| ADR-058 | Site cash book: an append-only ledger of cash in and out, written through one function | Proposed | Cash book (Nikhil) |
| ADR-059 | Team page: change a role, resend an invite, and never lose the last owner | Proposed | Identity & Access |
| ADR-060 | Removing a member: a real delete, with assignments closed and no foreign key to memberships | Proposed | Identity & Access |
| ADR-061 | Project managers and accountants see only the sites they are assigned to | Proposed | Identity & Access |
| ADR-062 | A project manager's new site waits for the owner to approve it | Proposed | Sites |
| ADR-063 | A supervisor requests material; the owner or a project manager decides | Proposed | Materials & Inventory |
| ADR-064 | The owner asks a question in plain words and gets an answer from their own data | Proposed | Audit, Retention & Guards |
| ADR-065 | Only the invited email can accept an invite | Accepted | Identity & Access |
| ADR-066 | Delete my account: clear the person, keep the records, through one Identity function | Accepted | Identity & Access |
| ADR-067 | Profile picture: a private avatars bucket, one file per user, initials as the fallback | Accepted | Identity & Access |
| ADR-068 | Profile name and phone: edit your own row, no new function | Accepted | Identity & Access |
| ADR-069 | Verify account deletion and keep membership changes authoritative | Accepted | Identity & Access |
| ADR-070 | Encrypt Android SQLite and retained files for the pilot | Accepted | Offline Sync |
| ADR-071 | Minimize audit snapshots and enforce retention deadlines | Accepted | Audit, Retention & Guards |
| ADR-072 | Crash reporting: Sentry free plan, no personal data | Accepted | Platform |
| ADR-073 | Delete old synced rows from the phone outbox | Accepted | Offline Sync |
| ADR-074 | Sign in with Google, linked to the same person by verified email | Accepted | Identity & Access |
| ADR-075 | Push notifications for the field app, sent from the database | Accepted | Identity & Access |
| ADR-076 | Report a problem: a prepared mail with fixed facts, no server, no personal data | Accepted | Platform |
| ADR-077 | Leave guard: Back with typed, unsaved text asks first | Accepted | Platform |
| ADR-078 | Session ended by the server: Sign in says so, and unsent records stay | Accepted | Identity |
| ADR-079 | Update check: a card in More when a newer pilot build is out | Accepted | Platform |
| ADR-080 | Photos on Wi-Fi only: an opt-in switch in Settings | Accepted | Daily Reporting |
| ADR-081 | Owner's read-only "Today across sites" on the phone Home | Accepted | Identity & Access |
| ADR-082 | Add workers by pasting lines: new workers only, default trade and pay | Proposed | Workforce |
| ADR-083 | Owner Today on the web: two days, absent names, cement left, cash this week | Proposed | Identity & Access |
| ADR-084 | Positioning: the owner's view and one trusted record; offline is a quality rule | Proposed | Platform |
| ADR-085 | Money control scope | Accepted | Site cash book, Identity & Access, Audit, Daily Reporting |
| ADR-086 | DPR work items: dates, quantities on the report, progress view | Proposed | Daily Reporting |
| ADR-087 | Edit review queue: what counts as an edit, and where a check is kept | Proposed | Audit |
| ADR-088 | Photos of bills and payment requests | Proposed | Site cash book |
| ADR-089 | Hide rates and amounts: how it is enforced | Proposed | Identity & Access |
| ADR-090 | Overtime: the rate rule stays, two-tap entry, hours on Today | Proposed | Attendance, Wage Summaries |
| ADR-091 | Labour contractors: a gang in Workforce, a ledger from attendance and cash | Proposed | Workforce, Wage Summaries |
| ADR-092 | SiteSetu parity: nine additions, and add-on modules an owner switches on | Accepted | Platform, Identity & Access |
| ADR-093 | Names of who entered a money record | Accepted | Identity & Access |
| ADR-094 | Company invoice: the GST choices | Accepted | Company invoice |
| ADR-095 | Employee documents: what we hold, who sees it, when it goes | Accepted | Workforce |
