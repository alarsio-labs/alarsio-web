-- Audit, Retention & Guards: the owner's edit review queue. Issue #438, ADR-085 M6, ADR-087.
-- Which events are edits, who sees them (owner only), and that a check changes nothing else.
begin;

-- Org A: alice owner, carol PM, bob supervisor, dan accountant, all but alice on site 1.
-- Org B: eve owner.
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@x'),
  ('b0000000-0000-0000-0000-00000000000b', 'bob@x'),
  ('c0000000-0000-0000-0000-00000000000c', 'carol@x'),
  ('d0000000-0000-0000-0000-00000000000d', 'dan@x'),
  ('e0000000-0000-0000-0000-00000000000e', 'eve@x');
insert into public.organizations (id, name, created_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Org A', 'a0000000-0000-0000-0000-00000000000a'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Org B', 'e0000000-0000-0000-0000-00000000000e');
insert into public.memberships (org_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', 'owner'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000c', 'project_manager'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'supervisor'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000d', 'accountant'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-00000000000e', 'owner');
insert into public.sites (id, org_id, name, address, latitude, longitude, status, created_by) values
  ('51000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Site 1', 'x', 19.0, 73.0, 'active', 'a0000000-0000-0000-0000-00000000000a');
insert into public.site_assignments (org_id, site_id, user_id, assigned_by)
select 'aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', u, 'a0000000-0000-0000-0000-00000000000a'
  from unnest(array['b0000000-0000-0000-0000-00000000000b', 'c0000000-0000-0000-0000-00000000000c',
                    'd0000000-0000-0000-0000-00000000000d']::uuid[]) as u;
insert into public.workers (id, org_id, code, full_name, trade, pay_type, phone, created_by) values
  ('77000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'W1', 'Worker One', 'Mason', 'daily', '9000000001', 'a0000000-0000-0000-0000-00000000000a');
insert into public.worker_site_assignments (org_id, worker_id, site_id, assigned_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '77000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a');
insert into public.materials (id, org_id, site_id, name, unit, created_by) values
  ('a1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'Cement', 'bag', 'a0000000-0000-0000-0000-00000000000a');

-- Run one statement as a user: the rows it touched, or its SQLSTATE.
create function public.er_try(p_uid uuid, p_sql text) returns text language plpgsql as $$
declare v_rows bigint;
begin
  perform test_as(p_uid);
  execute p_sql;
  get diagnostics v_rows = row_count;
  execute 'reset role';
  return v_rows::text;
exception when others then
  execute 'reset role';
  return sqlstate;
end $$;

-- ---------------------------------------------- first records, edits, decisions

do $$
declare
  v_owner  uuid := 'a0000000-0000-0000-0000-00000000000a';
  v_sup    uuid := 'b0000000-0000-0000-0000-00000000000b';
  v_org    uuid := 'aaaaaaaa-0000-0000-0000-000000000001';
  v_site   uuid := '51000000-0000-0000-0000-000000000001';
  v_worker uuid := '77000000-0000-0000-0000-000000000001';
  v_mat    uuid := 'a1000000-0000-0000-0000-000000000001';
  v_today  date := (now() at time zone 'Asia/Kolkata')::date;
  v_day    uuid := gen_random_uuid();
  v_report uuid := gen_random_uuid();
  v_cash   uuid := gen_random_uuid();
  v_adv    uuid := gen_random_uuid();
  v_corr   uuid := gen_random_uuid();
begin
  -- First records: none of these is an edit.
  perform test_as(v_sup);
  insert into public.attendance_days (id, org_id, site_id, attendance_date) values (v_day, v_org, v_site, v_today);
  insert into public.attendance_entries (org_id, site_id, attendance_date, worker_id, status)
    values (v_org, v_site, v_today, v_worker, 'present');
  perform public.apply_cash_entry(v_cash, v_site, v_today, 'received', 100000);
  perform public.apply_worker_advance(v_adv, v_site, v_worker, v_today, 5000);
  perform public.apply_material_transaction(gen_random_uuid(), v_mat, 'receipt', 10, v_today);
  insert into public.daily_reports (id, org_id, site_id, report_date, status, headcount, work_done)
    values (v_report, v_org, v_site, v_today - 1, 'draft', 5, 'Footing');
  update public.daily_reports set headcount = 6 where id = v_report;
  update public.daily_reports set status = 'submitted' where id = v_report;

  -- Edits, in this order.
  update public.attendance_entries set status = 'half_day', note = 'left early' where worker_id = v_worker;
  perform public.apply_cash_entry(gen_random_uuid(), v_site, v_today, 'received', 100000, null, v_cash);
  perform public.apply_worker_advance(gen_random_uuid(), v_site, v_worker, v_today, 5000, null, v_adv);
  perform public.apply_material_transaction(gen_random_uuid(), v_mat, 'adjustment', -1, v_today, 'Torn bag');
  update public.daily_reports set headcount = 8, edit_reason = 'Counted again' where id = v_report;
  reset role;

  -- Decisions: approving the day and reviewing the report are not edits.
  perform test_as(v_owner);
  perform public.review_attendance_day(v_day, true);
  perform public.review_daily_report(v_report);
  reset role;

  -- A correction is an edit when it is approved, not when it is proposed.
  perform test_as(v_sup);
  insert into public.attendance_corrections (id, org_id, site_id, attendance_date, worker_id, new_status, reason)
    values (v_corr, v_org, v_site, v_today, v_worker, 'absent', 'Was not there');
  reset role;
  perform test_as(v_owner);
  perform public.review_attendance_correction(v_corr, true);
  reset role;
end $$;

-- ------------------------------------------------------- what the owner sees

do $$
declare
  v_owner uuid := 'a0000000-0000-0000-0000-00000000000a';
  v_sup   uuid := 'b0000000-0000-0000-0000-00000000000b';
  v_list  text;
  r       record;
begin
  perform test_as(v_owner);
  select string_agg(table_name, ' ' order by audit_id) into v_list from public.edit_review_queue;
  perform test_assert(v_list = 'attendance_entries cash_entries worker_advances material_transactions daily_report_revisions attendance_entries',
    'the queue holds the edits and nothing else: ' || coalesce(v_list, 'empty'));
  perform test_assert(not exists (select 1 from public.edit_review_queue where checked_at is not null), 'all start Pending');
  perform test_assert(not exists (select 1 from public.edit_review_queue
    where site_id <> '51000000-0000-0000-0000-000000000001'), 'each row has its site');

  select * into r from public.edit_review_queue where table_name = 'attendance_entries' order by audit_id limit 1;
  perform test_assert(r.actor_id = v_sup and r.old_data ->> 'status' = 'present' and r.new_data ->> 'status' = 'half_day',
    'who, old and new of a mark change');
  perform test_assert(not r.new_data ? 'note', 'notes are not kept (ADR-071)');
  perform test_assert((select actor_id = v_owner from public.edit_review_queue
    where table_name = 'attendance_entries' order by audit_id desc limit 1), 'a correction is by who approved it');
  reset role;
end $$;

-- --------------------------------------------- everyone else gets nothing

do $$
declare
  v_uid    uuid;
  v_audit  bigint;
  v_insert text;
begin
  select audit_id into v_audit from public.edit_events order by audit_id limit 1;
  v_insert := format('insert into public.edit_reviews (org_id, audit_id) values (%L, %s)',
                     'aaaaaaaa-0000-0000-0000-000000000001', v_audit);

  -- PM, supervisor, accountant, another organisation's owner.
  foreach v_uid in array array['c0000000-0000-0000-0000-00000000000c', 'b0000000-0000-0000-0000-00000000000b',
                               'd0000000-0000-0000-0000-00000000000d', 'e0000000-0000-0000-0000-00000000000e']::uuid[] loop
    perform test_assert(er_try(v_uid, 'select 1 from public.edit_review_queue') = '0', 'queue is closed to ' || v_uid);
    perform test_assert(er_try(v_uid, 'select 1 from public.edit_events') = '0', 'events are closed to ' || v_uid);
    perform test_assert(er_try(v_uid, v_insert) = '42501', 'no check by ' || v_uid);
  end loop;

  -- Eve cannot file A's event under her own organisation either.
  perform test_assert(er_try('e0000000-0000-0000-0000-00000000000e', format(
    'insert into public.edit_reviews (org_id, audit_id) values (%L, %s)', 'bbbbbbbb-0000-0000-0000-000000000002', v_audit))
    = '42501', 'another organisation cannot check A''s event');

  perform test_as_anon();
  begin
    perform 1 from public.edit_review_queue;
    perform test_assert(false, 'anon read the queue');
  exception when insufficient_privilege then null;
  end;
  reset role;
end $$;

-- ------------------------------------------------------------------- checking

do $$
declare
  v_owner  uuid := 'a0000000-0000-0000-0000-00000000000a';
  v_org    uuid := 'aaaaaaaa-0000-0000-0000-000000000001';
  v_audit  bigint;
  v_first  bigint;
  v_insert text;
  v_before text;
begin
  select audit_id into v_audit from public.edit_events where table_name = 'cash_entries';
  select id into v_first from public.audit_log where table_name = 'cash_entries' and not new_data ? 'reverses_id';
  v_insert := format('insert into public.edit_reviews (org_id, audit_id) values (%L, %s)', v_org, v_audit);
  select concat((select jsonb_agg(to_jsonb(a) order by a.id) from public.audit_log a where a.table_name <> 'edit_reviews'),
                (select jsonb_agg(to_jsonb(c) order by c.id) from public.cash_entries c)) into v_before;

  perform test_assert(er_try(v_owner, format('insert into public.edit_reviews (org_id, audit_id) values (%L, %s)', v_org, v_first))
    = '42501', 'a first record cannot be checked');
  perform test_assert(er_try(v_owner, format('insert into public.edit_reviews (org_id, audit_id, checked_by) values (%L, %s, %L)',
    v_org, v_audit, 'b0000000-0000-0000-0000-00000000000b')) = '42501', 'who checked cannot be chosen');
  perform test_assert(er_try(v_owner, v_insert) = '1', 'the owner marks it Checked');
  perform test_assert(er_try(v_owner, v_insert) = '23505', 'one check per event');
  perform test_assert(er_try(v_owner, 'update public.edit_reviews set checked_at = now()') = '42501', 'a check cannot be changed');
  perform test_assert(er_try(v_owner, 'delete from public.edit_reviews') = '42501', 'a check cannot be removed');

  perform test_as(v_owner);
  perform test_assert((select checked_by = v_owner and checked_at is not null from public.edit_review_queue where audit_id = v_audit),
    'who and when are stored');
  perform test_assert((select count(*) = 5 from public.edit_review_queue where checked_at is null), 'five stay Pending');
  reset role;

  perform test_assert(v_before = concat(
    (select jsonb_agg(to_jsonb(a) order by a.id) from public.audit_log a where a.table_name <> 'edit_reviews'),
    (select jsonb_agg(to_jsonb(c) order by c.id) from public.cash_entries c)), 'the record and the trail are unchanged');
end $$;

-- ------------------------------------------- a check goes with its audit event

do $$
declare
  v_owner uuid := 'a0000000-0000-0000-0000-00000000000a';
  v_org   uuid := 'aaaaaaaa-0000-0000-0000-000000000001';
  v_old   bigint;
begin
  insert into public.audit_log (table_name, row_id, operation, actor_id, org_id, new_data, occurred_at)
    values ('daily_report_revisions', gen_random_uuid(), 'INSERT', v_owner, v_org, '{}', now() - interval '3 years 1 day')
    returning id into v_old;
  perform test_assert(er_try(v_owner, format('insert into public.edit_reviews (org_id, audit_id) values (%L, %s)', v_org, v_old)) = '1',
    'an old edit can be checked');
  perform public.run_audit_retention();
  perform test_assert(not exists (select 1 from public.edit_reviews where audit_id = v_old), 'the check expires with its event');
  perform test_assert((select count(*) = 1 from public.edit_reviews), 'other checks stay');
end $$;

rollback;
