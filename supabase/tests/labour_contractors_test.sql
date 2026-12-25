-- Labour contractors (ADR-091, #408): who manages gangs, who is in one, and that
-- attendance and advances keep the gang they were saved with. Shim style, no pgTAP.
begin;

-- Org A: alice owner, carol PM, bob supervisor of site 1, dave accountant. Org B: eve owner.
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@x'),
  ('b0000000-0000-0000-0000-00000000000b', 'bob@x'),
  ('c0000000-0000-0000-0000-00000000000c', 'carol@x'),
  ('d0000000-0000-0000-0000-00000000000d', 'dave@x'),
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
insert into public.sites (id, org_id, name, address, latitude, longitude, created_by) values
  ('51000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Site 1', 'x', 19.0, 73.0, 'a0000000-0000-0000-0000-00000000000a');
insert into public.site_assignments (org_id, site_id, user_id, assigned_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-00000000000a');
insert into public.workers (id, org_id, code, full_name, trade, pay_type, created_by) values
  ('77000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'W-001', 'Ravi', 'mason',  'daily', 'a0000000-0000-0000-0000-00000000000a'),
  ('77000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'W-002', 'Sita', 'helper', 'daily', 'a0000000-0000-0000-0000-00000000000a');
insert into public.worker_site_assignments (org_id, worker_id, site_id, assigned_by, assigned_at) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '77000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', now() - interval '30 days'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '77000000-0000-0000-0000-000000000002', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', now() - interval '30 days');
insert into public.labour_contractors (id, org_id, name, created_by) values
  ('c1000000-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-000000000002', 'Gang B', 'e0000000-0000-0000-0000-00000000000e');

-- Run one statement as a user. Returns 'ok <rows>', or the SQLSTATE.
create function public.lc_try(p_uid uuid, p_sql text) returns text language plpgsql as $$
declare n bigint;
begin
  perform test_as(p_uid);
  execute p_sql;
  get diagnostics n = row_count;
  execute 'reset role';
  return 'ok ' || n;
exception when others then
  execute 'reset role';
  return sqlstate;
end $$;

-- ------------------------------------------------------------ who manages gangs
do $$
declare
  alice constant uuid := 'a0000000-0000-0000-0000-00000000000a';
  bob   constant uuid := 'b0000000-0000-0000-0000-00000000000b';
  carol constant uuid := 'c0000000-0000-0000-0000-00000000000c';
  dave  constant uuid := 'd0000000-0000-0000-0000-00000000000d';
  add_gang constant text := $q$insert into public.labour_contractors (org_id, name) values ('aaaaaaaa-0000-0000-0000-000000000001', %L)$q$;
  r text;
begin
  r := public.lc_try(alice, format(add_gang, 'Raju'));
  perform test_assert(r = 'ok 1', 'the owner adds a contractor: ' || r);
  r := public.lc_try(carol, format(add_gang, 'Imran'));
  perform test_assert(r = 'ok 1', 'the project manager adds a contractor: ' || r);
  r := public.lc_try(alice, format(add_gang, 'raju'));
  perform test_assert(r = '23505', 'a name is used once, ignoring case: ' || r);
  r := public.lc_try(alice, format(add_gang, ' Raju '));
  perform test_assert(r = '23514', 'a name is stored trimmed: ' || r);
  r := public.lc_try(bob, format(add_gang, 'Bobs'));
  perform test_assert(r = '42501', 'a supervisor cannot add one: ' || r);
  r := public.lc_try(dave, format(add_gang, 'Daves'));
  perform test_assert(r = '42501', 'an accountant cannot add one: ' || r);
  r := public.lc_try(bob, $q$update public.labour_contractors set name = 'X'$q$);
  perform test_assert(r = 'ok 0', 'a supervisor renames nothing: ' || r);
  r := public.lc_try(alice, $q$delete from public.labour_contractors$q$);
  perform test_assert(r = '42501', 'nobody deletes a contractor: ' || r);
  r := public.lc_try(bob, $q$select 1 from public.labour_contractors$q$);
  perform test_assert(r = 'ok 2', 'a supervisor reads their organisation''s names only: ' || r);
end $$;

-- ------------------------------------------------------------- who is in a gang
do $$
declare
  alice constant uuid := 'a0000000-0000-0000-0000-00000000000a';
  bob   constant uuid := 'b0000000-0000-0000-0000-00000000000b';
  raju uuid; r text;
begin
  select id into raju from public.labour_contractors where name = 'Raju';
  r := public.lc_try(bob, format($q$update public.workers set contractor_id = %L where code = 'W-001'$q$, raju));
  perform test_assert(r = 'ok 0', 'a supervisor cannot move a worker: ' || r);
  r := public.lc_try(alice, $q$update public.workers set contractor_id = 'c1000000-0000-0000-0000-0000000000b1' where code = 'W-001'$q$);
  perform test_assert(r = '23503', 'another organisation''s gang is refused: ' || r);
  r := public.lc_try(alice, format($q$update public.workers set contractor_id = %L where id = '77000000-0000-0000-0000-000000000001'$q$, raju));
  perform test_assert(r = 'ok 1', 'the owner puts a worker in a gang: ' || r);

  perform test_as(bob);
  perform test_assert(
    (select contractor_name from public.worker_roster where worker_id = '77000000-0000-0000-0000-000000000001') = 'Raju'
    and (select contractor_id from public.worker_roster where worker_id = '77000000-0000-0000-0000-000000000002') is null,
    'the supervisor''s roster says who is in which gang');
  execute 'reset role';
end $$;

-- ------------------------------------------- attendance and advances keep the gang
do $$
declare
  alice constant uuid := 'a0000000-0000-0000-0000-00000000000a';
  bob   constant uuid := 'b0000000-0000-0000-0000-00000000000b';
  raju uuid; imran uuid; r text;
begin
  select id into raju from public.labour_contractors where name = 'Raju';
  select id into imran from public.labour_contractors where name = 'Imran';

  insert into public.attendance_days (org_id, site_id, attendance_date, recorded_by) values
    ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', current_date - 2, bob);
  -- A client cannot choose the gang: the database writes it.
  insert into public.attendance_entries (org_id, site_id, attendance_date, worker_id, status, recorded_by, contractor_id) values
    ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', current_date - 2,
     '77000000-0000-0000-0000-000000000001', 'present', bob, imran),
    ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', current_date - 2,
     '77000000-0000-0000-0000-000000000002', 'present', bob, imran);
  perform test_assert(
    (select contractor_id from public.attendance_entries where worker_id = '77000000-0000-0000-0000-000000000001') = raju
    and (select contractor_id from public.attendance_entries where worker_id = '77000000-0000-0000-0000-000000000002') is null,
    'an entry takes the worker''s gang, not the one sent');

  perform test_as(alice);
  perform public.apply_worker_advance('f4000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001',
    '77000000-0000-0000-0000-000000000001', current_date - 2, 50000, null, null);
  execute 'reset role';

  -- The worker moves. Old rows stay with Raju.
  r := public.lc_try(alice, format($q$update public.workers set contractor_id = %L where id = '77000000-0000-0000-0000-000000000001'$q$, imran));
  perform test_assert(r = 'ok 1', 'the owner moves the worker: ' || r);
  update public.attendance_entries set status = 'half_day' where worker_id = '77000000-0000-0000-0000-000000000001';
  perform test_assert(
    (select contractor_id from public.attendance_entries where worker_id = '77000000-0000-0000-0000-000000000001') = raju,
    'a later change to the entry keeps its gang');

  perform test_as(alice);
  perform public.apply_worker_advance('f4000000-0000-0000-0000-000000000002', '51000000-0000-0000-0000-000000000001',
    '77000000-0000-0000-0000-000000000001', current_date - 2, 50000, null, 'f4000000-0000-0000-0000-000000000001');
  execute 'reset role';
  perform test_assert(
    (select count(*) from public.worker_advances where contractor_id = raju) = 2,
    'an advance and its reversal stay with the same gang');
end $$;

select 'labour contractor assertions passed' as result;
rollback;
