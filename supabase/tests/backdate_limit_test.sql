-- Sites: the back-date edit limit per user per site. Issue #407, ADR-085 M5.
-- set_backdate_limit (owner only) and check_backdate_limit (raises PS410) from migration
-- 20261222110000_site_assignments_backdate_limit.sql. The write paths that call the check are
-- tested in their own suites when they are wired in.
begin;

-- Org A: owner a01, project manager a02, supervisors a03 and a04 (both on A One), accountant a05,
-- supervisor a06 (no assignment). Org B: owner b01.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000a01', 'owner-a@test.local'),
  ('00000000-0000-0000-0000-000000000a02', 'pm-a@test.local'),
  ('00000000-0000-0000-0000-000000000a03', 'sup-a@test.local'),
  ('00000000-0000-0000-0000-000000000a04', 'sup-a2@test.local'),
  ('00000000-0000-0000-0000-000000000a05', 'acct-a@test.local'),
  ('00000000-0000-0000-0000-000000000a06', 'sup-a3@test.local'),
  ('00000000-0000-0000-0000-000000000b01', 'owner-b@test.local');

insert into public.organizations (id, name, created_by) values
  ('10000000-0000-0000-0000-00000000000a', 'Org A', '00000000-0000-0000-0000-000000000a01'),
  ('10000000-0000-0000-0000-00000000000b', 'Org B', '00000000-0000-0000-0000-000000000b01');

insert into public.memberships (org_id, user_id, role) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000a01', 'owner'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000a02', 'project_manager'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000a03', 'supervisor'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000a04', 'supervisor'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000a05', 'accountant'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000a06', 'supervisor'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000b01', 'owner');

insert into public.sites (id, org_id, name, address, latitude, longitude, status, created_by) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-00000000000a', 'A One', 'Pune', 18.520400, 73.856700, 'active', '00000000-0000-0000-0000-000000000a01'),
  ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-00000000000a', 'A Two', 'Pune', 18.530400, 73.866700, 'active', '00000000-0000-0000-0000-000000000a01');

insert into public.site_assignments (org_id, site_id, user_id, assigned_by) values
  ('10000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000a02', '00000000-0000-0000-0000-000000000a01'),
  ('10000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000a03', '00000000-0000-0000-0000-000000000a01'),
  ('10000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000a04', '00000000-0000-0000-0000-000000000a01'),
  ('10000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000a05', '00000000-0000-0000-0000-000000000a01');

-- Helpers for this suite only (rolled back at the end). They return the SQLSTATE of the call, or 'ok'.
create function public.test_set_limit(p_site uuid, p_user uuid, p_days integer) returns text language plpgsql as $$
begin
  perform public.set_backdate_limit(p_site, p_user, p_days);
  return 'ok';
exception when others then return sqlstate;
end $$;

create function public.test_check(p_site uuid, p_date date, p_saved date default null) returns text language plpgsql as $$
begin
  perform public.check_backdate_limit(p_site, p_date, p_saved);
  return 'ok';
exception when others then return sqlstate;
end $$;

-- ================================================ 1. who may set the limit
do $$
declare
  site constant uuid := '20000000-0000-0000-0000-0000000000a1';
  u uuid;
  s text;
begin
  -- Not the owner of the organisation: refused. A user cannot change their own limit either.
  foreach u in array array[
    '00000000-0000-0000-0000-000000000a02'::uuid,
    '00000000-0000-0000-0000-000000000a03'::uuid,
    '00000000-0000-0000-0000-000000000a05'::uuid,
    '00000000-0000-0000-0000-000000000b01'::uuid
  ] loop
    perform test_as(u);
    s := public.test_set_limit(site, '00000000-0000-0000-0000-000000000a03', 9);
    perform test_assert(s = '42501', '[1.01] ' || u || ' cannot set a limit, got ' || s);
    reset role;
  end loop;

  perform test_as_anon();
  s := public.test_set_limit(site, '00000000-0000-0000-0000-000000000a03', 9);
  perform test_assert(s = '42501', '[1.02] anon cannot call the setter, got ' || s);
  s := public.test_check(site, current_date);
  perform test_assert(s = '42501', '[1.03] anon cannot call the check, got ' || s);
  reset role;

  perform test_assert(
    (select count(*) from public.site_assignments where backdate_limit_days is not null) = 0,
    '[1.04] no limit was written by a refused call');

  perform test_as('00000000-0000-0000-0000-000000000a01');
  s := public.test_set_limit(site, '00000000-0000-0000-0000-000000000a06', 1);
  perform test_assert(s = 'P0002', '[1.05] a user with no open assignment is refused, got ' || s);
  s := public.test_set_limit(site, '00000000-0000-0000-0000-000000000a03', -1);
  perform test_assert(s = '22023', '[1.06] a negative limit is refused, got ' || s);
  s := public.test_set_limit('20000000-0000-0000-0000-0000000000ff', '00000000-0000-0000-0000-000000000a03', 1);
  perform test_assert(s = '42501', '[1.07] an unknown site is refused, got ' || s);
  reset role;
end $$;

-- A client has no UPDATE right on the column, whoever it is. The only way in is the setter.
do $$
declare
  u uuid;
  s text;
begin
  foreach u in array array[
    '00000000-0000-0000-0000-000000000a01'::uuid,
    '00000000-0000-0000-0000-000000000a03'::uuid
  ] loop
    perform test_as(u);
    s := null;
    begin
      update public.site_assignments set backdate_limit_days = 9;
    exception when others then s := sqlstate; end;
    perform test_assert(s = '42501', '[1.08] ' || u || ' cannot update the column directly, got ' || coalesce(s, 'no error'));
    reset role;
  end loop;

  s := null;
  begin
    update public.site_assignments set backdate_limit_days = -1
     where user_id = '00000000-0000-0000-0000-000000000a03';
  exception when others then s := sqlstate; end;
  perform test_assert(s = '23514', '[1.09] the column refuses a negative value, got ' || coalesce(s, 'no error'));
end $$;

-- ====================================================== 2. the window
do $$
declare
  site constant uuid := '20000000-0000-0000-0000-0000000000a1';
  sup  constant uuid := '00000000-0000-0000-0000-000000000a03';
  today date := (now() at time zone 'Asia/Kolkata')::date;
  s text;
begin
  perform test_as('00000000-0000-0000-0000-000000000a01');
  perform public.set_backdate_limit(site, sup, 0);
  reset role;

  perform test_as(sup);
  perform test_assert(public.test_check(site, today) = 'ok', '[2.01] limit 0: today is allowed');
  s := public.test_check(site, today - 1);
  perform test_assert(s = 'PS410', '[2.02] limit 0: yesterday is refused, got ' || s);
  perform test_assert(public.test_check(site, today + 1) = 'ok', '[2.03] a future date is not the limit''s business');
  perform test_assert(public.test_check(site, null) = 'ok', '[2.04] no record date, nothing to check');
  perform test_assert(public.test_check('20000000-0000-0000-0000-0000000000a2', today - 30) = 'ok',
    '[2.05] a site where the user has no assignment carries no limit');
  reset role;

  perform test_as('00000000-0000-0000-0000-000000000a01');
  perform public.set_backdate_limit(site, sup, 2);
  reset role;

  perform test_as(sup);
  perform test_assert(public.test_check(site, today - 2) = 'ok', '[2.06] limit 2: two days back is allowed');
  s := public.test_check(site, today - 3);
  perform test_assert(s = 'PS410', '[2.07] limit 2: three days back is refused, got ' || s);
  reset role;

  -- Unset keeps today's access, even with a stale stamp.
  perform test_as('00000000-0000-0000-0000-000000000a04');
  perform test_assert(public.test_check(site, today - 30) = 'ok', '[2.08] limit unset: 30 days back is allowed');
  perform test_assert(public.test_check(site, today - 30, today - 20) = 'ok', '[2.09] limit unset: a stale stamp is not refused');
  reset role;

  -- The owner is never limited, even with a limit of 0 on their own row.
  insert into public.site_assignments (org_id, site_id, user_id, assigned_by, backdate_limit_days)
  values ('10000000-0000-0000-0000-00000000000a', site, '00000000-0000-0000-0000-000000000a01',
          '00000000-0000-0000-0000-000000000a01', 0);
  perform test_as('00000000-0000-0000-0000-000000000a01');
  perform test_assert(public.test_check(site, today - 30) = 'ok', '[2.10] the owner is exempt');
  reset role;
end $$;

-- ================================================== 3. a record saved offline
do $$
declare
  site constant uuid := '20000000-0000-0000-0000-0000000000a1';
  sup  constant uuid := '00000000-0000-0000-0000-000000000a03';
  today date := (now() at time zone 'Asia/Kolkata')::date;
  s text;
begin
  perform test_as(sup);  -- limit 2

  perform test_assert(public.test_check(site, today, today) = 'ok', '[3.01] saved today, dated today');
  -- Saved three days ago, synced now: judged by the save date, not by today.
  perform test_assert(public.test_check(site, today - 5, today - 3) = 'ok', '[3.02] saved 3 days ago: 2 days before that is allowed');
  s := public.test_check(site, today - 6, today - 3);
  perform test_assert(s = 'PS410', '[3.03] saved 3 days ago: 3 days before that is refused, got ' || s);
  perform test_assert(public.test_check(site, today - 7, today - 7) = 'ok', '[3.04] a 7 day old stamp is the oldest allowed');
  s := public.test_check(site, today - 8, today - 8);
  perform test_assert(s = 'PS410', '[3.05] an 8 day old stamp is refused, got ' || s);
  s := public.test_check(site, today, today + 1);
  perform test_assert(s = 'PS410', '[3.06] a stamp after the server''s date is refused, got ' || s);
  reset role;
end $$;

-- ===================================== 4. an ended assignment does not carry over
do $$
declare
  site constant uuid := '20000000-0000-0000-0000-0000000000a1';
  sup  constant uuid := '00000000-0000-0000-0000-000000000a03';
  today date := (now() at time zone 'Asia/Kolkata')::date;
  s text;
begin
  update public.site_assignments set unassigned_at = now()
   where site_id = site and user_id = sup and unassigned_at is null;
  insert into public.site_assignments (org_id, site_id, user_id, assigned_by)
  values ('10000000-0000-0000-0000-00000000000a', site, sup, '00000000-0000-0000-0000-000000000a01');

  perform test_as(sup);
  perform test_assert(public.test_check(site, today - 30) = 'ok', '[4.01] a new assignment starts with no limit');
  reset role;

  perform test_as('00000000-0000-0000-0000-000000000a01');
  s := public.test_set_limit(site, sup, 0);
  perform test_assert(s = 'ok', '[4.02] the setter changes the open row, got ' || s);
  reset role;
  perform test_assert(
    (select count(*) from public.site_assignments
      where site_id = site and user_id = sup and unassigned_at is not null and backdate_limit_days is not null) = 1,
    '[4.03] the closed row keeps the old value and only the open row changed');
end $$;

-- ======================================================== 5. the audit row
do $$
declare
  site constant uuid := '20000000-0000-0000-0000-0000000000a1';
  u    constant uuid := '00000000-0000-0000-0000-000000000a04';
  a_id uuid;
  r record;
begin
  select id into a_id from public.site_assignments where site_id = site and user_id = u and unassigned_at is null;

  perform test_as('00000000-0000-0000-0000-000000000a01');
  perform public.set_backdate_limit(site, u, 4);
  perform public.set_backdate_limit(site, u, 6);
  perform public.set_backdate_limit(site, u, null);
  reset role;

  select * into r from public.audit_log
   where table_name = 'site_assignments' and row_id = a_id and operation = 'UPDATE'
     and new_data ->> 'backdate_limit_days' = '4';
  perform test_assert(found and not (r.old_data ? 'backdate_limit_days'), '[5.01] the first change records the new limit and no old one');

  perform test_assert(exists (
    select 1 from public.audit_log
     where table_name = 'site_assignments' and row_id = a_id and operation = 'UPDATE'
       and old_data ->> 'backdate_limit_days' = '4' and new_data ->> 'backdate_limit_days' = '6'
       and actor_id = '00000000-0000-0000-0000-000000000a01'),
    '[5.02] the second change records old 4, new 6 and the owner as actor');

  perform test_assert(exists (
    select 1 from public.audit_log
     where table_name = 'site_assignments' and row_id = a_id and operation = 'UPDATE'
       and old_data ->> 'backdate_limit_days' = '6' and not (new_data ? 'backdate_limit_days')),
    '[5.03] clearing the limit records old 6 and no new value');
end $$;

rollback;
