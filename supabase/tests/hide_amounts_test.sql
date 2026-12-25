-- Hide rates and amounts per user (#406, ADR-085 M5, ADR-089): the switch and the wage side.
begin;

-- Org A: owner a01, project manager a02, supervisor a03, accountant a05.
-- Org B: owner b01; a05 is also its accountant, so the switch is per organisation.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000a01', 'owner-a@test.local'),
  ('00000000-0000-0000-0000-000000000a02', 'pm-a@test.local'),
  ('00000000-0000-0000-0000-000000000a03', 'sup-a@test.local'),
  ('00000000-0000-0000-0000-000000000a05', 'acct-a@test.local'),
  ('00000000-0000-0000-0000-000000000b01', 'owner-b@test.local');

insert into public.organizations (id, name, created_by) values
  ('10000000-0000-0000-0000-00000000000a', 'Org A', '00000000-0000-0000-0000-000000000a01'),
  ('10000000-0000-0000-0000-00000000000b', 'Org B', '00000000-0000-0000-0000-000000000b01');

insert into public.memberships (org_id, user_id, role) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000a01', 'owner'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000a02', 'project_manager'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000a03', 'supervisor'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000a05', 'accountant'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000b01', 'owner'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000a05', 'accountant');

insert into public.sites (id, org_id, name, address, latitude, longitude, status, created_by) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-00000000000a', 'A One', 'Pune', 0, 0, 'active', '00000000-0000-0000-0000-000000000a01'),
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-00000000000b', 'B One', 'Indore', 0, 0, 'active', '00000000-0000-0000-0000-000000000b01');

insert into public.workers (id, org_id, code, full_name, trade, pay_type, created_by) values
  ('77000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000a', 'W-001', 'Ravi', 'mason', 'daily', '00000000-0000-0000-0000-000000000a01'),
  ('77000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-00000000000b', 'W-001', 'Bela', 'mason', 'daily', '00000000-0000-0000-0000-000000000b01');

insert into public.worker_site_assignments (org_id, worker_id, site_id, assigned_by, assigned_at) values
  ('10000000-0000-0000-0000-00000000000a', '77000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000a01', now() - interval '30 days');

insert into public.worker_wage_rates (org_id, worker_id, rate, effective_from, created_by) values
  ('10000000-0000-0000-0000-00000000000a', '77000000-0000-0000-0000-000000000001', 800, current_date - 30, '00000000-0000-0000-0000-000000000a01'),
  ('10000000-0000-0000-0000-00000000000b', '77000000-0000-0000-0000-0000000000b1', 700, current_date - 30, '00000000-0000-0000-0000-000000000b01');

insert into public.attendance_days (org_id, site_id, attendance_date, recorded_by) values
  ('10000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-0000000000a1', current_date - 9, '00000000-0000-0000-0000-000000000a03');
insert into public.attendance_entries (org_id, site_id, attendance_date, worker_id, status, recorded_by) values
  ('10000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-0000000000a1', current_date - 9, '77000000-0000-0000-0000-000000000001', 'present', '00000000-0000-0000-0000-000000000a03');
update public.attendance_days
   set status = 'approved', reviewed_by = '00000000-0000-0000-0000-000000000a02', reviewed_at = now() - interval '3 hours';

insert into public.wage_periods (id, org_id, period_type, start_date, end_date, created_by) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000a', 'week', current_date - 10, current_date - 4, '00000000-0000-0000-0000-000000000a01');

-- Run one statement as a user: 'ok' or the SQLSTATE.
create function public.ha_try(p_user uuid, p_sql text) returns text language plpgsql as $$
declare s text := 'ok';
begin
  perform test_as(p_user);
  begin execute p_sql; exception when others then s := sqlstate; end;
  execute 'reset role';
  return s;
end $$;

-- What a user reads of org A's money: "rates,lines,line days,adjustments,summary,by site".
create function public.ha_wages(p_user uuid) returns text language plpgsql as $$
declare r text;
begin
  perform test_as(p_user);
  select concat_ws(',',
    (select count(*) from public.worker_wage_rates where org_id = '10000000-0000-0000-0000-00000000000a'),
    (select count(*) from public.wage_lines),
    (select count(*) from public.wage_line_days),
    (select count(*) from public.wage_adjustments),
    (select count(*) from public.wage_summary),
    (select count(*) from public.wage_summary_by_site)) into r;
  execute 'reset role';
  return r;
end $$;

create function public.ha_set(p_by uuid, p_user uuid, p_hidden boolean) returns text language sql as $$
  select public.ha_try(p_by, format('select public.set_hide_amounts(%L, %L, %L)',
    '10000000-0000-0000-0000-00000000000a', p_user, p_hidden));
$$;

do $$
declare
  v_owner constant uuid := '00000000-0000-0000-0000-000000000a01';
  v_pm    constant uuid := '00000000-0000-0000-0000-000000000a02';
  v_sup   constant uuid := '00000000-0000-0000-0000-000000000a03';
  v_acct  constant uuid := '00000000-0000-0000-0000-000000000a05';
  v_owner_b constant uuid := '00000000-0000-0000-0000-000000000b01';
  v_calc  constant text := 'select public.calculate_wage_period(''30000000-0000-0000-0000-000000000001'')';
  v_diff  constant text := 'select * from public.wage_period_attendance_changes(''30000000-0000-0000-0000-000000000001'')';
begin
  perform test_assert(ha_try(v_owner, v_calc) = 'ok', 'the owner calculates the period');
  perform test_assert(ha_try(v_owner, $q$insert into public.wage_adjustments (org_id, period_id, worker_id, amount, reason)
    values ('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-000000000001', '77000000-0000-0000-0000-000000000001', 50, 'bonus')$q$) = 'ok',
    'the owner adds an adjustment');
  perform test_assert(ha_wages(v_acct) = '1,1,1,1,1,1', 'the accountant reads wages before the switch: ' || ha_wages(v_acct));

  -- only the owner of the organisation turns it on
  perform test_assert(ha_set(v_acct, v_acct, false) = '42501', 'an accountant cannot set it');
  perform test_assert(ha_set(v_pm, v_acct, true) = '42501', 'a project manager cannot set it');
  perform test_assert(ha_set(v_sup, v_acct, true) = '42501', 'a supervisor cannot set it');
  perform test_assert(ha_set(v_owner_b, v_acct, true) = '42501', 'another owner cannot set it');
  perform test_assert(ha_set(v_owner, v_owner, true) = '22023', 'an owner cannot be hidden');
  perform test_assert(ha_set(v_owner, v_owner_b, true) = 'P0002', 'a non-member cannot be hidden');
  perform test_assert(ha_try(v_owner, 'update public.memberships set hide_amounts = true') = '42501',
    'no client writes the column');
  perform test_assert(ha_set(v_owner, v_acct, true) = 'ok', 'the owner hides the accountant');

  -- hidden: nothing from any table, view or function
  perform test_assert(ha_wages(v_acct) = '0,0,0,0,0,0', 'a hidden accountant reads no wages: ' || ha_wages(v_acct));
  perform test_as(v_acct);
  perform test_assert(
    public.worker_rate_on('77000000-0000-0000-0000-000000000001', current_date) is null,
    'worker_rate_on gives a hidden user nothing');
  perform test_assert(
    (select count(*) from public.worker_wage_rates where org_id = '10000000-0000-0000-0000-00000000000b') = 1,
    'the switch is per organisation');
  execute 'reset role';
  perform test_assert(ha_wages(v_owner) = '1,1,1,1,1,1', 'the owner still reads wages');

  -- it only removes read access: the accountant still records what they know
  perform test_assert(ha_try(v_acct, v_calc) = 'ok', 'a hidden accountant can still calculate');
  perform test_assert(ha_try(v_acct, $q$insert into public.worker_wage_rates (org_id, worker_id, rate, effective_from)
    values ('10000000-0000-0000-0000-00000000000a', '77000000-0000-0000-0000-000000000001', 900, current_date)$q$) = 'ok',
    'a hidden accountant can still add a rate');
  perform test_assert(ha_try(v_acct, $q$insert into public.wage_adjustments (org_id, period_id, worker_id, amount, reason)
    values ('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-000000000001', '77000000-0000-0000-0000-000000000001', -10, 'fine')$q$) = 'ok',
    'a hidden accountant can still add an adjustment');

  -- the definer function that returns an amount difference
  perform test_assert(ha_try(v_owner, 'select public.lock_wage_period(''30000000-0000-0000-0000-000000000001'')') = 'ok', 'lock');
  perform test_assert(ha_try(v_owner, v_diff) = 'ok', 'the owner reads the changes since the lock');
  perform test_assert(ha_try(v_acct, v_diff) = '42501', 'a hidden accountant gets no amount differences');

  -- the audit row carries the old and new switch
  perform test_assert(exists (
    select 1 from public.audit_log
    where old_data ->> 'hide_amounts' = 'false' and new_data ->> 'hide_amounts' = 'true'),
    'audit records the switch');

  -- a promoted user is an owner and sees amounts
  update public.memberships set role = 'owner'
   where org_id = '10000000-0000-0000-0000-00000000000a' and user_id = v_acct;
  perform test_as(v_acct);
  perform test_assert(public.can_see_amounts('10000000-0000-0000-0000-00000000000a'), 'an owner is never hidden');
  execute 'reset role';
  update public.memberships set role = 'accountant'
   where org_id = '10000000-0000-0000-0000-00000000000a' and user_id = v_acct;

  perform test_assert(ha_set(v_owner, v_acct, false) = 'ok', 'the owner turns it off');
  perform test_assert(ha_wages(v_acct) = '2,1,1,2,1,1', 'the accountant reads wages again: ' || ha_wages(v_acct));
end $$;

rollback;
