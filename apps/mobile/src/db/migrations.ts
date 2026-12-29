// Every migration of the on-device database, in order.
// Owner: Offline Sync (Nikhil).
//
// Append only. Never edit or renumber a migration that has shipped: a phone that
// already ran it will not run it again.

import type { DeviceMigration } from './run-migrations';

export const deviceMigrations: readonly DeviceMigration[] = [
  {
    // Issue #39. One row per (entity, record_id); seq is the send order.
    version: 1,
    name: 'outbox',
    sql: `
      create table outbox (
        seq             integer primary key autoincrement,
        entity          text not null check (entity in (
                          'site_visits', 'attendance_days', 'attendance_entries',
                          'attendance_corrections', 'daily_reports', 'report_photos',
                          'material_transactions')),
        record_id       text not null check (length(record_id) = 36),
        payload         text not null check (json_valid(payload) and json_type(payload) = 'object'),
        status          text not null default 'pending' check (status in (
                          'pending', 'syncing', 'synced', 'failed', 'conflict', 'rejected')),
        reason          text,
        attempts        integer not null default 0 check (attempts >= 0),
        next_attempt_at text,
        dirty           integer not null default 0 check (dirty in (0, 1)),
        created_at      text not null,
        updated_at      text not null,
        unique (entity, record_id)
      );
      create index outbox_status_seq on outbox (status, seq);
    `,
  },
  {
    // Issue #47. Small per-install settings, such as the device id sent with each push.
    version: 2,
    name: 'device settings',
    sql: `
      create table device_settings (
        key   text primary key check (length(key) between 1 and 64),
        value text not null
      );
    `,
  },
  {
    // Issue #54, ADR-020. The user who saved each row; only their session sends it.
    // Null only for rows saved before this migration, which are never sent.
    version: 3,
    name: 'outbox author',
    sql: `
      alter table outbox add column author_id text
        check (author_id is null or length(author_id) = 36);
      create index outbox_author_status_seq on outbox (author_id, status, seq);
    `,
  },
  {
    // Issue #49. Read-only copies of what the signed-in user may see, replaced
    // whole by each pull. mirror_state says whose copy it is (ADR-020): reads
    // for anyone else return nothing. Quantities are integer thousandths,
    // exact for the server's numeric(…, 3). The roster keeps each assignment's
    // assigned and unassigned day (Asia/Kolkata), so the phone can answer
    // "rostered on this date" as the server does (ADR-021 D10).
    version: 4,
    name: 'mirrors',
    sql: `
      create table mirror_sites (
        id                text primary key check (length(id) = 36),
        name              text not null,
        address           text not null,
        latitude          real not null,
        longitude         real not null,
        geofence_radius_m integer not null,
        status            text not null
      );
      create table mirror_materials (
        id               text primary key check (length(id) = 36),
        site_id          text not null check (length(site_id) = 36),
        name             text not null,
        unit             text not null,
        threshold_milli  integer,
        balance_milli    integer not null
      );
      create index mirror_materials_site on mirror_materials (site_id, name);
      create table mirror_roster (
        assignment_id text primary key check (length(assignment_id) = 36),
        worker_id     text not null check (length(worker_id) = 36),
        site_id       text not null check (length(site_id) = 36),
        code          text not null,
        name          text not null,
        trade         text not null,
        assigned_on   text not null check (length(assigned_on) = 10),
        unassigned_on text check (unassigned_on is null or length(unassigned_on) = 10)
      );
      create index mirror_roster_site on mirror_roster (site_id, assigned_on);
      create table mirror_state (
        id           integer primary key check (id = 1),
        user_id      text not null check (length(user_id) = 36),
        refreshed_at text not null
      );
    `,
  },
  {
    // Issue #79, ADR-034. Every Attendance payload names the site's organisation
    // (the composite key to sites), and the phone had no way to know it. Nullable:
    // a phone that already holds a mirror keeps its sites, and the next pull fills
    // the column. Until then the capture screens say "connect once to refresh".
    version: 5,
    name: 'mirror sites org_id',
    sql: `
      alter table mirror_sites add column org_id text
        check (org_id is null or length(org_id) = 36);
    `,
  },
  {
    // Issue #81 PR 2, ADR-037. Daily Reporting's upload queue: the file of a report
    // photo waits here, in the app's own folder, until its metadata is accepted and
    // the file is in the report-photos bucket. Owned by its author, like the outbox
    // (ADR-020). The limits are the bucket's and report_photos' (ADR-013 R4).
    version: 6,
    name: 'report photo files',
    sql: `
      create table report_photo_files (
        record_id       text primary key check (length(record_id) = 36),
        author_id       text not null check (length(author_id) = 36),
        report_id       text not null check (length(report_id) = 36),
        local_uri       text not null check (length(local_uri) > 0),
        storage_path    text not null check (length(storage_path) > 0),
        content_type    text not null check (content_type in ('image/jpeg', 'image/png', 'image/webp')),
        size_bytes      integer not null check (size_bytes between 1 and 10485760),
        state           text not null default 'waiting' check (state in ('waiting', 'uploaded', 'refused')),
        attempts        integer not null default 0 check (attempts >= 0),
        next_attempt_at text,
        created_at      text not null,
        updated_at      text not null
      );
      create index report_photo_files_author on report_photo_files (author_id, state, created_at);
      create index report_photo_files_report on report_photo_files (author_id, report_id, created_at);
    `,
  },
  {
    // Issue #127, ADR-049. The fourth pull mirror: Attendance's approved days for the
    // last week, so the day register knows a day is approved before the first edit. A
    // copy of what the server holds, replaced whole by each pull and owned by one user
    // through mirror_state (ADR-023). Overtime is integer hundredths, exact for the
    // server's numeric(4,2).
    version: 7,
    name: 'mirror approved days',
    sql: `
      create table mirror_approved_days (
        entry_id            text primary key check (length(entry_id) = 36),
        site_id             text not null check (length(site_id) = 36),
        worker_id           text not null check (length(worker_id) = 36),
        work_date           text not null check (length(work_date) = 10),
        status              text not null check (status in ('present', 'absent', 'half_day', 'leave')),
        overtime_hundredths integer not null check (overtime_hundredths between 0 and 800),
        approved_at         text not null
      );
      create index mirror_approved_days_site on mirror_approved_days (site_id, work_date);
    `,
  },
  {
    // Issue #136, ADR-051. The fifth pull mirror: the signed-in author's own daily reports
    // of the last 14 days from Daily Reporting's view daily_report_status, so the phone can
    // show a manager's send-back and its note (#137). Replaced whole by each pull and owned by
    // one user through mirror_state (ADR-023). Drafts are never in the view.
    version: 8,
    name: 'mirror report status',
    sql: `
      create table mirror_report_status (
        id          text primary key check (length(id) = 36),
        site_id     text not null check (length(site_id) = 36),
        report_date text not null check (length(report_date) = 10),
        status      text not null check (status in ('submitted', 'reviewed', 'rejected')),
        review_note text,
        reviewed_at text
      );
      create index mirror_report_status_site on mirror_report_status (site_id, report_date);
    `,
  },
  {
    // Issue #234, ADR-053. The sixth pull mirror: every entry of the current and the previous
    // month on the sites the user sees, from Attendance's view attendance_month_entries, with
    // the status of its day. It gives the worker month screen its marks, and tells the register
    // a day is approved beyond the week mirror_approved_days reaches. Replaced whole by each
    // pull and owned by one user through mirror_state (ADR-023). Overtime is integer hundredths.
    version: 9,
    name: 'mirror month entries',
    sql: `
      create table mirror_month_entries (
        entry_id            text primary key check (length(entry_id) = 36),
        site_id             text not null check (length(site_id) = 36),
        worker_id           text not null check (length(worker_id) = 36),
        work_date           text not null check (length(work_date) = 10),
        status              text not null check (status in ('present', 'absent', 'half_day', 'leave')),
        overtime_hundredths integer not null check (overtime_hundredths between 0 and 800),
        day_status          text not null check (day_status in ('open', 'approved', 'rejected'))
      );
      create index mirror_month_entries_worker on mirror_month_entries (site_id, worker_id, work_date);
      create index mirror_month_entries_day on mirror_month_entries (site_id, work_date);
    `,
  },
  {
    // The month rows can be older than the rest: a pull whose month fetch failed keeps them
    // (ADR-053). This is when they were last replaced; a phone on version 9 had them as old as the pull.
    version: 10,
    name: 'month mirror refresh time',
    sql: `
      alter table mirror_state add column month_refreshed_at text;
      update mirror_state set month_refreshed_at = refreshed_at;
    `,
  },
  {
    // Issue #239, ADR-054. The outbox may now hold worker_advances. SQLite cannot change a
    // CHECK, so the table is rebuilt with the new list and every row, id and send order kept.
    version: 11,
    name: 'outbox worker advances',
    sql: `
      create table outbox_new (
        seq             integer primary key autoincrement,
        entity          text not null check (entity in (
                          'site_visits', 'attendance_days', 'attendance_entries',
                          'attendance_corrections', 'daily_reports', 'report_photos',
                          'material_transactions', 'worker_advances')),
        record_id       text not null check (length(record_id) = 36),
        payload         text not null check (json_valid(payload) and json_type(payload) = 'object'),
        status          text not null default 'pending' check (status in (
                          'pending', 'syncing', 'synced', 'failed', 'conflict', 'rejected')),
        reason          text,
        attempts        integer not null default 0 check (attempts >= 0),
        next_attempt_at text,
        dirty           integer not null default 0 check (dirty in (0, 1)),
        created_at      text not null,
        updated_at      text not null,
        author_id       text check (author_id is null or length(author_id) = 36),
        unique (entity, record_id)
      );
      insert into outbox_new (seq, entity, record_id, payload, status, reason, attempts,
                              next_attempt_at, dirty, created_at, updated_at, author_id)
        select seq, entity, record_id, payload, status, reason, attempts,
               next_attempt_at, dirty, created_at, updated_at, author_id
          from outbox;
      drop table outbox;
      alter table outbox_new rename to outbox;
      create index outbox_status_seq on outbox (status, seq);
      create index outbox_author_status_seq on outbox (author_id, status, seq);
    `,
  },
  {
    // Issue #239, ADR-054. The seventh pull mirror: the advances of this and the last month on the
    // sites the user sees, from worker_advances under RLS, so advances recorded elsewhere show here.
    // Replaced whole by each pull and owned by one user through mirror_state (ADR-023).
    version: 12,
    name: 'mirror advances',
    sql: `
      create table mirror_advances (
        id           text primary key check (length(id) = 36),
        site_id      text not null check (length(site_id) = 36),
        worker_id    text not null check (length(worker_id) = 36),
        paid_on      text not null check (length(paid_on) = 10),
        amount_paise integer not null check (amount_paise > 0),
        note         text,
        reverses_id  text check (reverses_id is null or length(reverses_id) = 36)
      );
      create index mirror_advances_site on mirror_advances (site_id, paid_on);
    `,
  },
  {
    // Issue #267, ADR-057. The report mirror also holds the report's content, so a report edited
    // on the web or filed on another device shows here. Nullable: a row from before this version
    // has no content until the next pull, and null means "not known".
    version: 13,
    name: 'mirror report content',
    sql: `
      alter table mirror_report_status add column headcount integer;
      alter table mirror_report_status add column work_done text;
      alter table mirror_report_status add column blockers text;
      alter table mirror_report_status add column serious_blocker integer;
      alter table mirror_report_status add column safety_incident integer;
      alter table mirror_report_status add column next_day_plan text;
    `,
  },
  {
    // Issue #258, ADR-058. The outbox may now hold cash_entries. Rebuilt like version 11:
    // SQLite cannot change a CHECK, so every row, id and send order is kept.
    version: 14,
    name: 'outbox cash entries',
    sql: `
      create table outbox_new (
        seq             integer primary key autoincrement,
        entity          text not null check (entity in (
                          'site_visits', 'attendance_days', 'attendance_entries',
                          'attendance_corrections', 'daily_reports', 'report_photos',
                          'material_transactions', 'worker_advances', 'cash_entries')),
        record_id       text not null check (length(record_id) = 36),
        payload         text not null check (json_valid(payload) and json_type(payload) = 'object'),
        status          text not null default 'pending' check (status in (
                          'pending', 'syncing', 'synced', 'failed', 'conflict', 'rejected')),
        reason          text,
        attempts        integer not null default 0 check (attempts >= 0),
        next_attempt_at text,
        dirty           integer not null default 0 check (dirty in (0, 1)),
        created_at      text not null,
        updated_at      text not null,
        author_id       text check (author_id is null or length(author_id) = 36),
        unique (entity, record_id)
      );
      insert into outbox_new (seq, entity, record_id, payload, status, reason, attempts,
                              next_attempt_at, dirty, created_at, updated_at, author_id)
        select seq, entity, record_id, payload, status, reason, attempts,
               next_attempt_at, dirty, created_at, updated_at, author_id
          from outbox;
      drop table outbox;
      alter table outbox_new rename to outbox;
      create index outbox_status_seq on outbox (status, seq);
      create index outbox_author_status_seq on outbox (author_id, status, seq);
    `,
  },
  {
    // Issue #258, ADR-058. The eighth pull mirror: the cash entries of this and the last month on
    // the sites the user sees, read under RLS. Replaced whole by each pull and owned by one user
    // through mirror_state (ADR-023).
    version: 15,
    name: 'mirror cash entries',
    sql: `
      create table mirror_cash_entries (
        id           text primary key check (length(id) = 36),
        site_id      text not null check (length(site_id) = 36),
        entry_date   text not null check (length(entry_date) = 10),
        category     text not null check (category in ('received', 'wages', 'material', 'transport', 'food', 'other')),
        amount_paise integer not null check (amount_paise > 0),
        note         text,
        reverses_id  text check (reverses_id is null or length(reverses_id) = 36)
      );
      create index mirror_cash_entries_site on mirror_cash_entries (site_id, entry_date);
    `,
  },
  {
    // ADR-063. The outbox may now hold material_requests. Rebuilt like version 14: SQLite cannot
    // change a CHECK, so every row, id and send order is kept. No mirror: the phone does not
    // read the decision back yet.
    version: 16,
    name: 'outbox material requests',
    sql: `
      create table outbox_new (
        seq             integer primary key autoincrement,
        entity          text not null check (entity in (
                          'site_visits', 'attendance_days', 'attendance_entries',
                          'attendance_corrections', 'daily_reports', 'report_photos',
                          'material_transactions', 'worker_advances', 'cash_entries',
                          'material_requests')),
        record_id       text not null check (length(record_id) = 36),
        payload         text not null check (json_valid(payload) and json_type(payload) = 'object'),
        status          text not null default 'pending' check (status in (
                          'pending', 'syncing', 'synced', 'failed', 'conflict', 'rejected')),
        reason          text,
        attempts        integer not null default 0 check (attempts >= 0),
        next_attempt_at text,
        dirty           integer not null default 0 check (dirty in (0, 1)),
        created_at      text not null,
        updated_at      text not null,
        author_id       text check (author_id is null or length(author_id) = 36),
        unique (entity, record_id)
      );
      insert into outbox_new (seq, entity, record_id, payload, status, reason, attempts,
                              next_attempt_at, dirty, created_at, updated_at, author_id)
        select seq, entity, record_id, payload, status, reason, attempts,
               next_attempt_at, dirty, created_at, updated_at, author_id
          from outbox;
      drop table outbox;
      alter table outbox_new rename to outbox;
      create index outbox_status_seq on outbox (status, seq);
      create index outbox_author_status_seq on outbox (author_id, status, seq);
    `,
  },
  {
    version: 17,
    name: 'encrypted device files',
    sql: `
      create table device_files (
        kind text not null check (kind in ('report-photos', 'avatars')),
        id text not null check (length(id) = 36),
        bytes blob not null,
        primary key (kind, id)
      );
    `,
  },
  {
    version: 18,
    name: 'outbox site column and read indexes',
    sql: `
      alter table outbox add column site_id text check (site_id is null or length(site_id) = 36);
      update outbox set site_id = lower(json_extract(payload, '$.site_id'))
        where length(json_extract(payload, '$.site_id')) = 36;
      create index outbox_author_entity_site_seq on outbox (author_id, entity, site_id, seq);
      create index outbox_author_entity_seq on outbox (author_id, entity, seq);
    `,
  },
  {
    // ADR-085. A cash entry is tagged site or office; an office entry does not move the box.
    // The mirror is replaced whole by each pull, so old rows are site entries until then.
    version: 19,
    name: 'mirror cash entry source',
    sql: `
      alter table mirror_cash_entries
        add column source text not null default 'site' check (source in ('site', 'office'));
    `,
  },
  {
    // ADR-086. The open work items, and the quantities on the server's copy of a report.
    version: 20,
    name: 'mirror work items',
    sql: `
      alter table mirror_report_status add column work_quantities text;
      create table mirror_work_items (
        id text primary key, site_id text not null, name text not null, unit text not null
      );
      `,
    },
  {
    // ADR-086. Closed items are held too, so a quantity already entered for one stays visible.
    version: 21,
    name: 'mirror work item closed',
    sql: `
      alter table mirror_work_items add column closed integer not null default 0;
    `,
  },
    {
    // ADR-085. The outbox may now hold parties and party_entries, rebuilt like version 16 (SQLite cannot
    // change a CHECK), with the site column and indexes of version 18. The mirrors are replaced whole by each pull.
    version: 22,
    name: 'parties and bills',
    sql: `
      create table outbox_new (
        seq             integer primary key autoincrement,
        entity          text not null check (entity in (
                          'site_visits', 'attendance_days', 'attendance_entries',
                          'attendance_corrections', 'daily_reports', 'report_photos',
                          'material_transactions', 'worker_advances', 'cash_entries',
                          'material_requests', 'parties', 'party_entries')),
        record_id       text not null check (length(record_id) = 36),
        payload         text not null check (json_valid(payload) and json_type(payload) = 'object'),
        status          text not null default 'pending' check (status in (
                          'pending', 'syncing', 'synced', 'failed', 'conflict', 'rejected')),
        reason          text,
        attempts        integer not null default 0 check (attempts >= 0),
        next_attempt_at text,
        dirty           integer not null default 0 check (dirty in (0, 1)),
        created_at      text not null,
        updated_at      text not null,
        author_id       text check (author_id is null or length(author_id) = 36),
        site_id         text check (site_id is null or length(site_id) = 36),
        unique (entity, record_id)
      );
      insert into outbox_new (seq, entity, record_id, payload, status, reason, attempts,
                              next_attempt_at, dirty, created_at, updated_at, author_id, site_id)
        select seq, entity, record_id, payload, status, reason, attempts,
               next_attempt_at, dirty, created_at, updated_at, author_id, site_id
          from outbox;
      drop table outbox;
      alter table outbox_new rename to outbox;
      create index outbox_status_seq on outbox (status, seq);
      create index outbox_author_status_seq on outbox (author_id, status, seq);
      create index outbox_author_entity_site_seq on outbox (author_id, entity, site_id, seq);
      create index outbox_author_entity_seq on outbox (author_id, entity, seq);
      create table mirror_parties (
        id     text primary key check (length(id) = 36),
        org_id text not null check (length(org_id) = 36),
        name   text not null
      );
      create table mirror_party_entries (
        id           text primary key check (length(id) = 36),
        site_id      text not null check (length(site_id) = 36),
        party_id     text not null check (length(party_id) = 36),
        entry_date   text not null check (length(entry_date) = 10),
        kind         text not null check (kind in ('bill', 'payment')),
        amount_paise integer not null check (amount_paise > 0),
        note         text,
        reverses_id  text check (reverses_id is null or length(reverses_id) = 36)
      );
      create index mirror_party_entries_site on mirror_party_entries (site_id, entry_date);
    `,
  },
  {
    // ADR-085. The outbox may now hold payment_requests, rebuilt like version 22. The mirror is replaced
    // whole by each pull; `status` is the office's decision, which the phone only reads.
    version: 23,
    name: 'payment requests',
    sql: `
      create table outbox_new (
        seq             integer primary key autoincrement,
        entity          text not null check (entity in (
                          'site_visits', 'attendance_days', 'attendance_entries',
                          'attendance_corrections', 'daily_reports', 'report_photos',
                          'material_transactions', 'worker_advances', 'cash_entries',
                          'material_requests', 'parties', 'party_entries', 'payment_requests')),
        record_id       text not null check (length(record_id) = 36),
        payload         text not null check (json_valid(payload) and json_type(payload) = 'object'),
        status          text not null default 'pending' check (status in (
                          'pending', 'syncing', 'synced', 'failed', 'conflict', 'rejected')),
        reason          text,
        attempts        integer not null default 0 check (attempts >= 0),
        next_attempt_at text,
        dirty           integer not null default 0 check (dirty in (0, 1)),
        created_at      text not null,
        updated_at      text not null,
        author_id       text check (author_id is null or length(author_id) = 36),
        site_id         text check (site_id is null or length(site_id) = 36),
        unique (entity, record_id)
      );
      insert into outbox_new (seq, entity, record_id, payload, status, reason, attempts,
                              next_attempt_at, dirty, created_at, updated_at, author_id, site_id)
        select seq, entity, record_id, payload, status, reason, attempts,
               next_attempt_at, dirty, created_at, updated_at, author_id, site_id
          from outbox;
      drop table outbox;
      alter table outbox_new rename to outbox;
      create index outbox_status_seq on outbox (status, seq);
      create index outbox_author_status_seq on outbox (author_id, status, seq);
      create index outbox_author_entity_site_seq on outbox (author_id, entity, site_id, seq);
      create index outbox_author_entity_seq on outbox (author_id, entity, seq);
      create table mirror_payment_requests (
        id           text primary key check (length(id) = 36),
        site_id      text not null check (length(site_id) = 36),
        party_id     text not null check (length(party_id) = 36),
        amount_paise integer not null check (amount_paise > 0),
        note         text,
        status       text not null check (status in ('pending', 'paid', 'declined', 'undone')),
        reason       text,
        requested_at text not null,
        cash_entry_id text
      );
      create index mirror_payment_requests_site on mirror_payment_requests (site_id, requested_at);
    `,
  },
  {
    // ADR-088. Photos of bills and payment requests: the outbox may now hold money_photos (rebuilt like
    // version 23), the file store takes their bucket, and money_photo_files queues the files.
    version: 24,
    name: 'bill and request photos',
    sql: `
      create table outbox_new (
        seq             integer primary key autoincrement,
        entity          text not null check (entity in (
                          'site_visits', 'attendance_days', 'attendance_entries',
                          'attendance_corrections', 'daily_reports', 'report_photos',
                          'material_transactions', 'worker_advances', 'cash_entries',
                          'material_requests', 'parties', 'party_entries', 'payment_requests',
                          'money_photos')),
        record_id       text not null check (length(record_id) = 36),
        payload         text not null check (json_valid(payload) and json_type(payload) = 'object'),
        status          text not null default 'pending' check (status in (
                          'pending', 'syncing', 'synced', 'failed', 'conflict', 'rejected')),
        reason          text,
        attempts        integer not null default 0 check (attempts >= 0),
        next_attempt_at text,
        dirty           integer not null default 0 check (dirty in (0, 1)),
        created_at      text not null,
        updated_at      text not null,
        author_id       text check (author_id is null or length(author_id) = 36),
        site_id         text check (site_id is null or length(site_id) = 36),
        unique (entity, record_id)
      );
      insert into outbox_new (seq, entity, record_id, payload, status, reason, attempts,
                              next_attempt_at, dirty, created_at, updated_at, author_id, site_id)
        select seq, entity, record_id, payload, status, reason, attempts,
               next_attempt_at, dirty, created_at, updated_at, author_id, site_id
          from outbox;
      drop table outbox;
      alter table outbox_new rename to outbox;
      create index outbox_status_seq on outbox (status, seq);
      create index outbox_author_status_seq on outbox (author_id, status, seq);
      create index outbox_author_entity_site_seq on outbox (author_id, entity, site_id, seq);
      create index outbox_author_entity_seq on outbox (author_id, entity, seq);
      create table device_files_new (
        kind text not null check (kind in ('report-photos', 'avatars', 'money-photos')),
        id text not null check (length(id) = 36),
        bytes blob not null,
        primary key (kind, id)
      );
      insert into device_files_new (kind, id, bytes) select kind, id, bytes from device_files;
      drop table device_files;
      alter table device_files_new rename to device_files;
      create table money_photo_files (
        record_id       text primary key check (length(record_id) = 36),
        author_id       text not null check (length(author_id) = 36),
        entry_id        text not null check (length(entry_id) = 36),
        local_uri       text not null,
        storage_path    text not null,
        content_type    text not null check (content_type in ('image/jpeg', 'image/png', 'image/webp')),
        size_bytes      integer not null check (size_bytes between 1 and 10485760),
        state           text not null default 'waiting' check (state in ('waiting', 'uploaded', 'refused')),
        attempts        integer not null default 0 check (attempts >= 0),
        next_attempt_at text,
        created_at      text not null,
        updated_at      text not null
      );
      create index money_photo_files_author on money_photo_files (author_id, state, created_at);
      create index money_photo_files_entry on money_photo_files (author_id, entry_id, created_at);
    `,
  },
  {
    // ADR-089. Whether the owner has hidden amounts from the signed-in user, as of the last pull.
    version: 25,
    name: 'hidden amounts',
    sql: `alter table mirror_state add column amounts_hidden integer not null default 0 check (amounts_hidden in (0, 1));`,
  },
  {
    version: 26,
    name: 'labour contractors',
    sql: `
      alter table mirror_roster add column contractor_id text;
      alter table mirror_roster add column contractor_name text;
    `,
  },
  {
    // ADR-062. A site waiting for the owner is now mirrored, to be shown and not worked on.
    // Everything already here came from an approved-only pull.
    version: 27,
    name: 'site approval',
    sql: `alter table mirror_sites add column approval_status text not null default 'approved'
            check (approval_status in ('pending', 'approved', 'rejected'));`,
  },
  {
    // ADR-092. One row per add-on that was on at the last pull, per organisation. No row means hidden.
    version: 28,
    name: 'module switches',
    sql: `
      create table mirror_modules (
        org_id text not null,
        module text not null,
        primary key (org_id, module)
      );
    `,
  },
  {
    version: 29,
    name: 'father name',
    sql: `alter table mirror_roster add column father_name text;`,
  },
  {
    // ADR-092, issue #475. Expense heads: on the cash mirror, and the owner's own to pick from.
    version: 30,
    name: 'expense heads',
    sql: `
      alter table mirror_cash_entries add column head text;
      alter table mirror_cash_entries add column quantity real;
      alter table mirror_cash_entries add column rate_paise integer;
      create table mirror_expense_heads (
        id     text primary key,
        org_id text not null,
        name   text not null
      );
    `,
  },
  {
    // ADR-092, issue #476. Requests gain a photo, a receipt link and a status mirror: the outbox takes the
    // two new records (rebuilt like version 24), and the file store takes the new bucket.
    version: 31,
    name: 'material request status',
    sql: `
      create table outbox_new (
        seq             integer primary key autoincrement,
        entity          text not null check (entity in (
                          'site_visits', 'attendance_days', 'attendance_entries',
                          'attendance_corrections', 'daily_reports', 'report_photos',
                          'material_transactions', 'worker_advances', 'cash_entries',
                          'material_requests', 'parties', 'party_entries', 'payment_requests',
                          'money_photos', 'material_request_photos', 'material_request_receipts')),
        record_id       text not null check (length(record_id) = 36),
        payload         text not null check (json_valid(payload) and json_type(payload) = 'object'),
        status          text not null default 'pending' check (status in (
                          'pending', 'syncing', 'synced', 'failed', 'conflict', 'rejected')),
        reason          text,
        attempts        integer not null default 0 check (attempts >= 0),
        next_attempt_at text,
        dirty           integer not null default 0 check (dirty in (0, 1)),
        created_at      text not null,
        updated_at      text not null,
        author_id       text check (author_id is null or length(author_id) = 36),
        site_id         text check (site_id is null or length(site_id) = 36),
        unique (entity, record_id)
      );
      insert into outbox_new (seq, entity, record_id, payload, status, reason, attempts,
                              next_attempt_at, dirty, created_at, updated_at, author_id, site_id)
        select seq, entity, record_id, payload, status, reason, attempts,
               next_attempt_at, dirty, created_at, updated_at, author_id, site_id
          from outbox;
      drop table outbox;
      alter table outbox_new rename to outbox;
      create index outbox_status_seq on outbox (status, seq);
      create index outbox_author_status_seq on outbox (author_id, status, seq);
      create index outbox_author_entity_site_seq on outbox (author_id, entity, site_id, seq);
      create index outbox_author_entity_seq on outbox (author_id, entity, seq);
      create table device_files_new (
        kind text not null check (kind in ('report-photos', 'avatars', 'money-photos', 'material-request-photos')),
        id text not null check (length(id) = 36),
        bytes blob not null,
        primary key (kind, id)
      );
      insert into device_files_new (kind, id, bytes) select kind, id, bytes from device_files;
      drop table device_files;
      alter table device_files_new rename to device_files;
      create table material_request_photo_files (
        record_id       text primary key check (length(record_id) = 36),
        author_id       text not null check (length(author_id) = 36),
        entry_id        text not null check (length(entry_id) = 36),
        local_uri       text not null,
        storage_path    text not null,
        content_type    text not null check (content_type in ('image/jpeg', 'image/png', 'image/webp')),
        size_bytes      integer not null check (size_bytes between 1 and 10485760),
        state           text not null default 'waiting' check (state in ('waiting', 'uploaded', 'refused')),
        attempts        integer not null default 0 check (attempts >= 0),
        next_attempt_at text,
        created_at      text not null,
        updated_at      text not null
      );
      create index material_request_photo_files_author on material_request_photo_files (author_id, state, created_at);
      create index material_request_photo_files_entry on material_request_photo_files (author_id, entry_id, created_at);
      create table mirror_material_requests (
        id             text primary key,
        site_id        text not null,
        material_id    text not null,
        quantity_milli integer not null,
        note           text,
        needed_by      text,
        status         text not null check (status in ('pending', 'approved', 'sent', 'rejected')),
        reason         text,
        requested_at   text not null,
        received       integer not null default 0 check (received in (0, 1))
      );
    `,
  },
  {
    // ADR-092, issue #479. The store: the outbox takes its issue and return (rebuilt like version 31),
    // and the two published views get mirrors.
    version: 32,
    name: 'store',
    sql: `
      create table outbox_new (
        seq             integer primary key autoincrement,
        entity          text not null check (entity in (
                          'site_visits', 'attendance_days', 'attendance_entries',
                          'attendance_corrections', 'daily_reports', 'report_photos',
                          'material_transactions', 'worker_advances', 'cash_entries',
                          'material_requests', 'parties', 'party_entries', 'payment_requests',
                          'money_photos', 'material_request_photos', 'material_request_receipts',
                          'store_movements')),
        record_id       text not null check (length(record_id) = 36),
        payload         text not null check (json_valid(payload) and json_type(payload) = 'object'),
        status          text not null default 'pending' check (status in (
                          'pending', 'syncing', 'synced', 'failed', 'conflict', 'rejected')),
        reason          text,
        attempts        integer not null default 0 check (attempts >= 0),
        next_attempt_at text,
        dirty           integer not null default 0 check (dirty in (0, 1)),
        created_at      text not null,
        updated_at      text not null,
        author_id       text check (author_id is null or length(author_id) = 36),
        site_id         text check (site_id is null or length(site_id) = 36),
        unique (entity, record_id)
      );
      insert into outbox_new (seq, entity, record_id, payload, status, reason, attempts,
                              next_attempt_at, dirty, created_at, updated_at, author_id, site_id)
        select seq, entity, record_id, payload, status, reason, attempts,
               next_attempt_at, dirty, created_at, updated_at, author_id, site_id
          from outbox;
      drop table outbox;
      alter table outbox_new rename to outbox;
      create index outbox_status_seq on outbox (status, seq);
      create index outbox_author_status_seq on outbox (author_id, status, seq);
      create index outbox_author_entity_site_seq on outbox (author_id, entity, site_id, seq);
      create index outbox_author_entity_seq on outbox (author_id, entity, seq);
      create table mirror_store_items (
        id           text primary key,
        site_id      text not null,
        name         text not null,
        min_quantity integer not null,
        in_stock     integer not null
      );
      create table mirror_store_out (
        issue_id    text primary key,
        site_id     text not null,
        item_id     text not null,
        item_name   text not null,
        holder_name text not null,
        issued_on   text not null,
        due_on      text,
        quantity    integer not null
      );
    `,
  },
  {
    // ADR-092, issue #478. Subcontractor work: the outbox takes a work entry and its photos (rebuilt
    // like version 31), the file store takes their bucket, and the site's work orders get a mirror.
    version: 33,
    name: 'subcontractor work',
    sql: `
      create table outbox_new (
        seq             integer primary key autoincrement,
        entity          text not null check (entity in (
                          'site_visits', 'attendance_days', 'attendance_entries',
                          'attendance_corrections', 'daily_reports', 'report_photos',
                          'material_transactions', 'worker_advances', 'cash_entries',
                          'material_requests', 'parties', 'party_entries', 'payment_requests',
                          'money_photos', 'material_request_photos', 'material_request_receipts',
                          'store_movements', 'work_entries', 'work_entry_photos')),
        record_id       text not null check (length(record_id) = 36),
        payload         text not null check (json_valid(payload) and json_type(payload) = 'object'),
        status          text not null default 'pending' check (status in (
                          'pending', 'syncing', 'synced', 'failed', 'conflict', 'rejected')),
        reason          text,
        attempts        integer not null default 0 check (attempts >= 0),
        next_attempt_at text,
        dirty           integer not null default 0 check (dirty in (0, 1)),
        created_at      text not null,
        updated_at      text not null,
        author_id       text check (author_id is null or length(author_id) = 36),
        site_id         text check (site_id is null or length(site_id) = 36),
        unique (entity, record_id)
      );
      insert into outbox_new (seq, entity, record_id, payload, status, reason, attempts,
                              next_attempt_at, dirty, created_at, updated_at, author_id, site_id)
        select seq, entity, record_id, payload, status, reason, attempts,
               next_attempt_at, dirty, created_at, updated_at, author_id, site_id
          from outbox;
      drop table outbox;
      alter table outbox_new rename to outbox;
      create index outbox_status_seq on outbox (status, seq);
      create index outbox_author_status_seq on outbox (author_id, status, seq);
      create index outbox_author_entity_site_seq on outbox (author_id, entity, site_id, seq);
      create index outbox_author_entity_seq on outbox (author_id, entity, seq);
      create table device_files_new (
        kind text not null check (kind in ('report-photos', 'avatars', 'money-photos', 'material-request-photos', 'work-entry-photos')),
        id text not null check (length(id) = 36),
        bytes blob not null,
        primary key (kind, id)
      );
      insert into device_files_new (kind, id, bytes) select kind, id, bytes from device_files;
      drop table device_files;
      alter table device_files_new rename to device_files;
      create table work_entry_photo_files (
        record_id       text primary key check (length(record_id) = 36),
        author_id       text not null check (length(author_id) = 36),
        entry_id        text not null check (length(entry_id) = 36),
        local_uri       text not null,
        storage_path    text not null,
        content_type    text not null check (content_type in ('image/jpeg', 'image/png', 'image/webp')),
        size_bytes      integer not null check (size_bytes between 1 and 10485760),
        state           text not null default 'waiting' check (state in ('waiting', 'uploaded', 'refused')),
        attempts        integer not null default 0 check (attempts >= 0),
        next_attempt_at text,
        created_at      text not null,
        updated_at      text not null
      );
      create index work_entry_photo_files_author on work_entry_photo_files (author_id, state, created_at);
      create index work_entry_photo_files_entry on work_entry_photo_files (author_id, entry_id, created_at);
      create table mirror_work_orders (
        id             text primary key,
        site_id        text not null,
        name           text not null,
        work_type      text not null,
        unit           text not null,
        quantity_milli integer not null,
        done_milli     integer not null
      );
    `,
  },
  {
    version: 34,
    name: 'vehicles and fuel',
    sql: `
      create table outbox_new (
        seq             integer primary key autoincrement,
        entity          text not null check (entity in (
                          'site_visits', 'attendance_days', 'attendance_entries',
                          'attendance_corrections', 'daily_reports', 'report_photos',
                          'material_transactions', 'worker_advances', 'cash_entries',
                          'material_requests', 'parties', 'party_entries', 'payment_requests',
                          'money_photos', 'material_request_photos', 'material_request_receipts',
                          'store_movements', 'work_entries', 'work_entry_photos',
                          'vehicle_days', 'fuel_movements')),
        record_id       text not null check (length(record_id) = 36),
        payload         text not null check (json_valid(payload) and json_type(payload) = 'object'),
        status          text not null default 'pending' check (status in (
                          'pending', 'syncing', 'synced', 'failed', 'conflict', 'rejected')),
        reason          text,
        attempts        integer not null default 0 check (attempts >= 0),
        next_attempt_at text,
        dirty           integer not null default 0 check (dirty in (0, 1)),
        created_at      text not null,
        updated_at      text not null,
        author_id       text check (author_id is null or length(author_id) = 36),
        site_id         text check (site_id is null or length(site_id) = 36),
        unique (entity, record_id)
      );
      insert into outbox_new (seq, entity, record_id, payload, status, reason, attempts,
                              next_attempt_at, dirty, created_at, updated_at, author_id, site_id)
        select seq, entity, record_id, payload, status, reason, attempts,
               next_attempt_at, dirty, created_at, updated_at, author_id, site_id
          from outbox;
      drop table outbox;
      alter table outbox_new rename to outbox;
      create index outbox_status_seq on outbox (status, seq);
      create index outbox_author_status_seq on outbox (author_id, status, seq);
      create index outbox_author_entity_site_seq on outbox (author_id, entity, site_id, seq);
      create index outbox_author_entity_seq on outbox (author_id, entity, seq);
      create table mirror_vehicles (
        id        text primary key,
        site_id   text not null,
        name      text not null,
        number    text,
        rate_unit text not null check (rate_unit in ('day', 'hour')),
        meter     text not null check (meter in ('km', 'hour'))
      );
      create table mirror_fuel_stock (
        site_id   text primary key,
        in_centi  integer not null,
        out_centi integer not null
      );
    `,
  },
  {
    // ADR-092, issue #481. Team tasks: the outbox takes a comment, a completion and a photo (rebuilt
    // like version 31), the file store takes their bucket, and the person's tasks get a mirror.
    version: 35,
    name: 'team tasks',
    sql: `
      create table outbox_new (
        seq             integer primary key autoincrement,
        entity          text not null check (entity in (
                          'site_visits', 'attendance_days', 'attendance_entries',
                          'attendance_corrections', 'daily_reports', 'report_photos',
                          'material_transactions', 'worker_advances', 'cash_entries',
                          'material_requests', 'parties', 'party_entries', 'payment_requests',
                          'money_photos', 'material_request_photos', 'material_request_receipts',
                          'store_movements', 'work_entries', 'work_entry_photos',
                          'vehicle_days', 'fuel_movements',
                          'task_comments', 'task_completions', 'task_photos')),
        record_id       text not null check (length(record_id) = 36),
        payload         text not null check (json_valid(payload) and json_type(payload) = 'object'),
        status          text not null default 'pending' check (status in (
                          'pending', 'syncing', 'synced', 'failed', 'conflict', 'rejected')),
        reason          text,
        attempts        integer not null default 0 check (attempts >= 0),
        next_attempt_at text,
        dirty           integer not null default 0 check (dirty in (0, 1)),
        created_at      text not null,
        updated_at      text not null,
        author_id       text check (author_id is null or length(author_id) = 36),
        site_id         text check (site_id is null or length(site_id) = 36),
        unique (entity, record_id)
      );
      insert into outbox_new (seq, entity, record_id, payload, status, reason, attempts,
                              next_attempt_at, dirty, created_at, updated_at, author_id, site_id)
        select seq, entity, record_id, payload, status, reason, attempts,
               next_attempt_at, dirty, created_at, updated_at, author_id, site_id
          from outbox;
      drop table outbox;
      alter table outbox_new rename to outbox;
      create index outbox_status_seq on outbox (status, seq);
      create index outbox_author_status_seq on outbox (author_id, status, seq);
      create index outbox_author_entity_site_seq on outbox (author_id, entity, site_id, seq);
      create index outbox_author_entity_seq on outbox (author_id, entity, seq);
      create table device_files_new (
        kind text not null check (kind in ('report-photos', 'avatars', 'money-photos', 'material-request-photos', 'work-entry-photos', 'task-photos')),
        id text not null check (length(id) = 36),
        bytes blob not null,
        primary key (kind, id)
      );
      insert into device_files_new (kind, id, bytes) select kind, id, bytes from device_files;
      drop table device_files;
      alter table device_files_new rename to device_files;
      create table task_photo_files (
        record_id       text primary key check (length(record_id) = 36),
        author_id       text not null check (length(author_id) = 36),
        task_id         text not null check (length(task_id) = 36),
        local_uri       text not null,
        storage_path    text not null,
        content_type    text not null check (content_type in ('image/jpeg', 'image/png', 'image/webp')),
        size_bytes      integer not null check (size_bytes between 1 and 10485760),
        state           text not null default 'waiting' check (state in ('waiting', 'uploaded', 'refused')),
        attempts        integer not null default 0 check (attempts >= 0),
        next_attempt_at text,
        created_at      text not null,
        updated_at      text not null
      );
      create index task_photo_files_author on task_photo_files (author_id, state, created_at);
      create index task_photo_files_task on task_photo_files (author_id, task_id, created_at);
      create table mirror_tasks (
        id      text primary key,
        site_id text not null,
        title   text not null,
        due_on  text not null,
        done_at text
      );
      create table mirror_task_comments (
        id         text primary key,
        task_id    text not null,
        author_id  text not null,
        body       text not null,
        created_at text not null
      );
    `,
  },
];
