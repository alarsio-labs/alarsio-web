-- The back-date limit on the write paths. Issue #407 step 2, ADR-085 M5.
-- Migration 20261222120000_back_date_limit_write_paths.sql: cash, advances, materials and
-- attendance call check_backdate_limit, and sync_push hands it the phone's saved_on and maps
-- PS410 to rejected / outside_edit_window. The limit itself is tested in backdate_limit_test.sql.
begin;

-- Org A: owner o1, supervisor s1 (limit 0 on A One), supervisor s2 (no limit on A One).
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000a01', 'owner@test.local'),
  ('00000000-0000-0000-0000-000000000a03', 'sup1@test.local'),
  ('00000000-0000-0000-0000-000000000a04', 'sup2@test.local');
insert into public.organizations (id, name, created_by) values
  ('10000000-0000-0000-0000-00000000000a', 'Org A', '00000000-0000-0000-0000-000000000a01');
insert into public.memberships (org_id, user_id, role) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000a01', 'owner'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000a03', 'supervisor'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000a04', 'supervisor');
insert into public.sites (id, org_id, name, address, latitude, longitude, status, created_by) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-00000000000a', 'A One', 'Pune', 0, 0, 'active', '00000000-0000-0000-0000-000000000a01');
insert into public.site_assignments (org_id, site_id, user_id, assigned_by, backdate_limit_days) values
  ('10000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000a03', '00000000-0000-0000-0000-000000000a01', 0),
  ('10000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000a04', '00000000-0000-0000-0000-000000000a01', null);
insert into public.workers (id, org_id, code, full_name, trade, pay_type, created_by) values
  ('77000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000a', 'W-001', 'Ravi', 'mason', 'daily', '00000000-0000-0000-0000-000000000a01');
insert into public.worker_site_assignments (org_id, worker_id, site_id, assigned_by, assigned_at) values
  ('10000000-0000-0000-0000-00000000000a', '77000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-0000000000a1',
   '00000000-0000-0000-0000-000000000a01', now() - interval '60 days');
insert into public.materials (id, org_id, site_id, name, unit, created_by) values
  ('a1000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-0000000000a1', 'Cement', 'bag', '00000000-0000-0000-0000-000000000a01');

-- A batch through sync_push as a user: one 'verdict / reason' text per record.
create function public.bw_push(p_uid uuid, p_records jsonb) returns text[] language plpgsql as $$
declare r jsonb; out text[] := '{}'; i int;
begin
  perform test_as(p_uid);
  r := public.sync_push(jsonb_build_object('version', 1, 'device_id', 'd1', 'records', p_records));
  execute 'reset role';
  for i in 0 .. jsonb_array_length(r -> 'results') - 1 loop
    out := out || ((r -> 'results' -> i ->> 'verdict') || ' / ' || coalesce(r -> 'results' -> i ->> 'reason', ''));
  end loop;
  return out;
end $$;

create function public.bw_one(p_uid uuid, p_entity text, p_id uuid, p_payload jsonb) returns text language sql as $$
  select (public.bw_push(p_uid, jsonb_build_array(
    jsonb_build_object('entity', p_entity, 'record_id', p_id, 'payload', p_payload))))[1]
$$;

-- A direct call as a user: 'ok' or the SQLSTATE.
create function public.bw_try(p_uid uuid, p_sql text) returns text language plpgsql as $$
begin
  perform test_as(p_uid);
  execute p_sql;
  execute 'reset role';
  return 'ok';
exception when others then
  execute 'reset role';
  return sqlstate;
end $$;

create function public.bw_today() returns date language sql as $$
  select (now() at time zone 'Asia/Kolkata')::date
$$;

create function public.bw_cash(p_on date, p_saved date default null) returns jsonb language sql as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'site_id', '20000000-0000-0000-0000-0000000000a1', 'entry_date', p_on, 'category', 'other',
    'amount_paise', 1000, 'saved_on', p_saved))
$$;

-- =============================================================== 1. cash, through sync_push
do $$
declare
  s1 constant uuid := '00000000-0000-0000-0000-000000000a03';
  o1 constant uuid := '00000000-0000-0000-0000-000000000a01';
  today date := public.bw_today();
  r text[];
begin
  perform test_assert(public.bw_one(s1, 'cash_entries', '5a000000-0000-0000-0000-000000000001', public.bw_cash(today)) = 'accepted / ',
    '[1.01] limit 0: a cash entry dated today is accepted');
  perform test_assert(public.bw_one(s1, 'cash_entries', '5a000000-0000-0000-0000-000000000002', public.bw_cash(today - 1)) = 'rejected / outside_edit_window',
    '[1.02] limit 0: a cash entry dated yesterday is rejected as outside_edit_window');
  perform test_assert(not exists (select 1 from public.cash_entries where id = '5a000000-0000-0000-0000-000000000002'),
    '[1.03] the refused entry left no row');

  -- Saved yesterday on the phone, synced now: judged by the save date.
  perform test_assert(public.bw_one(s1, 'cash_entries', '5a000000-0000-0000-0000-000000000003', public.bw_cash(today - 1, today - 1)) = 'accepted / ',
    '[1.04] saved yesterday, dated yesterday: accepted');
  -- A retry of that accepted record, now with no stamp, is still answered "done".
  perform test_assert(public.bw_one(s1, 'cash_entries', '5a000000-0000-0000-0000-000000000003', public.bw_cash(today - 1)) = 'accepted / ',
    '[1.05] a retry of an accepted record succeeds');
  perform test_assert(public.bw_one(s1, 'cash_entries', '5a000000-0000-0000-0000-000000000004', public.bw_cash(today - 9, today - 9)) = 'rejected / outside_edit_window',
    '[1.06] a stamp more than 7 days old is refused');
  perform test_assert(public.bw_one(s1, 'cash_entries', '5a000000-0000-0000-0000-000000000005', public.bw_cash(today, today + 1)) = 'rejected / outside_edit_window',
    '[1.07] a stamp after the server date is refused');

  -- A bad stamp is a bad payload.
  perform test_assert(public.bw_one(s1, 'cash_entries', '5a000000-0000-0000-0000-000000000006',
      public.bw_cash(today) || '{"saved_on": "yesterday"}') = 'rejected / invalid_payload', '[1.08] saved_on must be YYYY-MM-DD');
  perform test_assert(public.bw_one(s1, 'cash_entries', '5a000000-0000-0000-0000-000000000007',
      public.bw_cash(today) || '{"saved_on": 5}') = 'rejected / invalid_payload', '[1.09] saved_on must be a string');

  -- The stamp belongs to one record: the next record in the batch has none.
  r := public.bw_push(s1, jsonb_build_array(
    jsonb_build_object('entity', 'cash_entries', 'record_id', '5a000000-0000-0000-0000-000000000008', 'payload', public.bw_cash(today - 2, today - 2)),
    jsonb_build_object('entity', 'cash_entries', 'record_id', '5a000000-0000-0000-0000-000000000009', 'payload', public.bw_cash(today - 2))));
  perform test_assert(r[1] = 'accepted / ' and r[2] = 'rejected / outside_edit_window',
    '[1.10] the saved_on of one record does not reach the next, got ' || r[1] || ' then ' || r[2]);
  perform test_assert(coalesce(current_setting('alarsio.saved_on', true), '') = '',
    '[1.11] the setting is cleared after the batch');

  -- The owner is never limited. A reversal of an old entry is a back-dated write too.
  perform test_assert(public.bw_one(o1, 'cash_entries', '5a000000-0000-0000-0000-000000000010', public.bw_cash(today - 3)) = 'accepted / ',
    '[1.12] the owner records a cash entry dated three days ago');
  perform test_assert(public.bw_one(s1, 'cash_entries', '5a000000-0000-0000-0000-000000000011',
      public.bw_cash(today - 3) || '{"reverses_id": "5a000000-0000-0000-0000-000000000010"}') = 'rejected / outside_edit_window',
    '[1.13] limit 0: a reversal of an old entry is refused');

  -- No limit: nothing changes.
  perform test_assert(public.bw_one('00000000-0000-0000-0000-000000000a04', 'cash_entries', '5a000000-0000-0000-0000-000000000012', public.bw_cash(today - 20)) = 'accepted / ',
    '[1.14] a user with no limit is not refused');
end $$;

-- ============================================================== 2. cash, called directly
do $$
declare
  s1 constant uuid := '00000000-0000-0000-0000-000000000a03';
  today date := public.bw_today();
begin
  perform test_assert(public.bw_try(s1, format('select public.apply_cash_entry(%L, %L, %L, ''other'', 500)',
      '5a000000-0000-0000-0000-000000000020', '20000000-0000-0000-0000-0000000000a1', today - 1)) = 'PS410',
    '[2.01] apply_cash_entry raises PS410 for a back-dated write');
  perform test_assert(public.bw_try(s1, format('select public.apply_cash_entry(%L, %L, %L, ''other'', 500)',
      '5a000000-0000-0000-0000-000000000021', '20000000-0000-0000-0000-0000000000a1', today)) = 'ok',
    '[2.02] apply_cash_entry accepts today');
end $$;

-- ================================================================== 3. advances and materials
do $$
declare
  s1 constant uuid := '00000000-0000-0000-0000-000000000a03';
  site constant text := '20000000-0000-0000-0000-0000000000a1';
  today date := public.bw_today();
begin
  perform test_assert(public.bw_try(s1, format('select public.apply_worker_advance(%L, %L, %L, %L, 500)',
      '6a000000-0000-0000-0000-000000000001', site, '77000000-0000-0000-0000-000000000001', today - 1)) = 'PS410',
    '[3.01] an advance dated yesterday is refused');
  perform test_assert(public.bw_try(s1, format('select public.apply_worker_advance(%L, %L, %L, %L, 500)',
      '6a000000-0000-0000-0000-000000000002', site, '77000000-0000-0000-0000-000000000001', today)) = 'ok',
    '[3.02] an advance dated today is accepted');
  perform test_assert(public.bw_one(s1, 'worker_advances', '6a000000-0000-0000-0000-000000000003', jsonb_build_object(
      'site_id', site, 'worker_id', '77000000-0000-0000-0000-000000000001', 'paid_on', today - 1, 'amount_paise', 500))
      = 'rejected / outside_edit_window', '[3.03] through sync_push the advance is rejected as outside_edit_window');

  perform test_assert(public.bw_try(s1, format('select public.apply_material_transaction(%L, %L, ''receipt'', 5, %L)',
      '7a000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', today - 1)) = 'PS410',
    '[3.04] a material movement dated yesterday is refused');
  perform test_assert(public.bw_try(s1, format('select public.apply_material_transaction(%L, %L, ''receipt'', 5, %L)',
      '7a000000-0000-0000-0000-000000000002', 'a1000000-0000-0000-0000-000000000001', today)) = 'ok',
    '[3.05] a material movement dated today is accepted');
  perform test_assert(public.bw_one(s1, 'material_transactions', '7a000000-0000-0000-0000-000000000003', jsonb_build_object(
      'material_id', 'a1000000-0000-0000-0000-000000000001', 'kind', 'receipt', 'quantity', 5, 'occurred_on', today - 1))
      = 'rejected / outside_edit_window', '[3.06] through sync_push the movement is rejected as outside_edit_window');
end $$;

-- ===================================================================== 4. attendance
do $$
declare
  s1 constant uuid := '00000000-0000-0000-0000-000000000a03';
  s2 constant uuid := '00000000-0000-0000-0000-000000000a04';
  org constant text := '10000000-0000-0000-0000-00000000000a';
  site constant text := '20000000-0000-0000-0000-0000000000a1';
  w constant text := '77000000-0000-0000-0000-000000000001';
  today date := public.bw_today();
  r text;
begin
  perform test_assert(public.bw_one(s1, 'attendance_days', '8a000000-0000-0000-0000-000000000001',
      jsonb_build_object('org_id', org, 'site_id', site, 'attendance_date', today - 1)) = 'rejected / outside_edit_window',
    '[4.01] opening a day dated yesterday is refused');
  perform test_assert(public.bw_one(s1, 'attendance_days', '8a000000-0000-0000-0000-000000000002',
      jsonb_build_object('org_id', org, 'site_id', site, 'attendance_date', today)) = 'accepted / ',
    '[4.02] opening today is accepted');

  perform test_assert(public.bw_one(s1, 'attendance_entries', '8b000000-0000-0000-0000-000000000001',
      jsonb_build_object('org_id', org, 'site_id', site, 'attendance_date', today - 1, 'worker_id', w, 'status', 'present', 'overtime_hours', 0))
      = 'rejected / outside_edit_window', '[4.03] a new entry dated yesterday is refused');
  perform test_assert(public.bw_one(s1, 'attendance_entries', '8b000000-0000-0000-0000-000000000002',
      jsonb_build_object('org_id', org, 'site_id', site, 'attendance_date', today, 'worker_id', w, 'status', 'present', 'overtime_hours', 0))
      = 'accepted / ', '[4.04] a new entry dated today is accepted');

  -- Editing: a second phone with no limit saves yesterday's entry; the limited user cannot change it.
  perform test_assert(public.bw_one(s2, 'attendance_days', '8a000000-0000-0000-0000-000000000003',
      jsonb_build_object('org_id', org, 'site_id', site, 'attendance_date', today - 1)) = 'accepted / ',
    '[4.05] a user with no limit opens yesterday');
  perform test_assert(public.bw_one(s2, 'attendance_entries', '8b000000-0000-0000-0000-000000000003',
      jsonb_build_object('org_id', org, 'site_id', site, 'attendance_date', today - 1, 'worker_id', w, 'status', 'present', 'overtime_hours', 0))
      = 'accepted / ', '[4.06] a user with no limit records yesterday');
  r := public.bw_one('00000000-0000-0000-0000-000000000a03', 'attendance_entries', '8b000000-0000-0000-0000-000000000003',
      jsonb_build_object('org_id', org, 'site_id', site, 'attendance_date', today - 1, 'worker_id', w, 'status', 'absent', 'overtime_hours', 0));
  perform test_assert(r = 'rejected / outside_edit_window', '[4.07] limit 0: editing yesterday''s entry is refused, got ' || r);
  perform test_assert((select status from public.attendance_entries where id = '8b000000-0000-0000-0000-000000000003') = 'present',
    '[4.08] the refused edit changed nothing');
  -- The same content again is a replay, answered before the check.
  perform test_assert(public.bw_one(s1, 'attendance_entries', '8b000000-0000-0000-0000-000000000003',
      jsonb_build_object('org_id', org, 'site_id', site, 'attendance_date', today - 1, 'worker_id', w, 'status', 'present', 'overtime_hours', 0))
      = 'accepted / ', '[4.09] an exact replay is still accepted');

  r := public.bw_one(s1, 'attendance_corrections', '8c000000-0000-0000-0000-000000000001',
      jsonb_build_object('org_id', org, 'site_id', site, 'attendance_date', today - 3, 'worker_id', w,
                         'new_status', 'absent', 'new_overtime_hours', 0, 'reason', 'wrong'));
  perform test_assert(r = 'rejected / outside_edit_window', '[4.10] a correction of an old day is refused, got ' || r);

  perform test_assert(public.bw_try(s1, format('select public.mark_all_present(%L, %L)', site, today - 2)) = 'PS410',
    '[4.11] mark_all_present for an old day is refused');
  perform test_assert(public.bw_try(s1, format('select public.mark_all_present(%L, %L)', site, today)) = 'ok',
    '[4.12] mark_all_present for today is accepted');
end $$;

rollback;
