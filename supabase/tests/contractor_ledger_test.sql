-- The contractor ledger (ADR-091, #408): earned from approved days, paid from payments and
-- advances, the balance, cancelling a payment, who may see it, and a hidden user. No pgTAP.
begin;

-- Org A: alice owner, carol PM, bob supervisor, dave accountant of site 1. Org B: eve owner.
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
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-00000000000a'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000d', 'a0000000-0000-0000-0000-00000000000a');
insert into public.labour_contractors (id, org_id, name, created_by) values
  ('c1000000-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000001', 'Raju', 'a0000000-0000-0000-0000-00000000000a'),
  ('c1000000-0000-0000-0000-0000000000a2', 'aaaaaaaa-0000-0000-0000-000000000001', 'Imran', 'a0000000-0000-0000-0000-00000000000a'),
  ('c1000000-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-000000000002', 'Gang B', 'e0000000-0000-0000-0000-00000000000e');
insert into public.workers (id, org_id, code, full_name, trade, pay_type, created_by, contractor_id) values
  ('77000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'W-001', 'Ravi', 'mason',  'daily', 'a0000000-0000-0000-0000-00000000000a', 'c1000000-0000-0000-0000-0000000000a1'),
  ('77000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'W-002', 'Sita', 'helper', 'daily', 'a0000000-0000-0000-0000-00000000000a', 'c1000000-0000-0000-0000-0000000000a1');
insert into public.worker_site_assignments (org_id, worker_id, site_id, assigned_by, assigned_at) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '77000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', now() - interval '30 days'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '77000000-0000-0000-0000-000000000002', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', now() - interval '30 days');
insert into public.worker_wage_rates (org_id, worker_id, rate, effective_from, created_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '77000000-0000-0000-0000-000000000001', 500, current_date - 30, 'a0000000-0000-0000-0000-00000000000a'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '77000000-0000-0000-0000-000000000002', 400, current_date - 30, 'a0000000-0000-0000-0000-00000000000a');

-- Day -2 is approved: Ravi present with 2 h overtime, Sita half a day. Day -1 is not.
insert into public.attendance_days (org_id, site_id, attendance_date, recorded_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', current_date - 2, 'b0000000-0000-0000-0000-00000000000b'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', current_date - 1, 'b0000000-0000-0000-0000-00000000000b');
insert into public.attendance_entries (org_id, site_id, attendance_date, worker_id, status, overtime_hours, recorded_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', current_date - 2, '77000000-0000-0000-0000-000000000001', 'present', 2, 'b0000000-0000-0000-0000-00000000000b'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', current_date - 2, '77000000-0000-0000-0000-000000000002', 'half_day', 0, 'b0000000-0000-0000-0000-00000000000b'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', current_date - 1, '77000000-0000-0000-0000-000000000001', 'present', 0, 'b0000000-0000-0000-0000-00000000000b');
update public.attendance_days
   set status = 'approved', reviewed_by = 'a0000000-0000-0000-0000-00000000000a', reviewed_at = now()
 where attendance_date = current_date - 2;

-- Run one statement as a user. Returns 'ok <rows>', or the SQLSTATE.
create function public.cl_try(p_uid uuid, p_sql text) returns text language plpgsql as $$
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

-- Raju's ledger line as a user sees it: days, earned, paid, balance.
create function public.cl_line(p_uid uuid) returns text language plpgsql as $$
declare v text;
begin
  perform test_as(p_uid);
  select concat_ws(',', trim_scale(l.working_days), coalesce(l.earned_paise::text, '-'),
                   coalesce(l.paid_paise::text, '-'), coalesce(l.balance_paise::text, '-'))
    into v
    from public.contractor_ledger('aaaaaaaa-0000-0000-0000-000000000001') l
   where l.name = 'Raju';
  execute 'reset role';
  return v;
end $$;

do $$
declare
  alice constant uuid := 'a0000000-0000-0000-0000-00000000000a';
  bob   constant uuid := 'b0000000-0000-0000-0000-00000000000b';
  carol constant uuid := 'c0000000-0000-0000-0000-00000000000c';
  dave  constant uuid := 'd0000000-0000-0000-0000-00000000000d';
  eve   constant uuid := 'e0000000-0000-0000-0000-00000000000e';
  pay constant text := $q$select public.record_contractor_payment(%L, '51000000-0000-0000-0000-000000000001', %L, current_date - 1, %s, 'part')$q$;
  raju  constant uuid := 'c1000000-0000-0000-0000-0000000000a1';
  imran constant uuid := 'c1000000-0000-0000-0000-0000000000a2';
  ledger constant text := $q$select * from public.contractor_ledger('aaaaaaaa-0000-0000-0000-000000000001')$q$;
  earned bigint;
  r text;
begin
  -- 500 + 2 h overtime at Ravi's hourly rate, and half of 400 for Sita. Day -1 is not approved.
  earned := round(100 * (500 + 2 * (500 / public.wage_standard_day_hours()) * public.wage_overtime_multiplier() + 200));

  r := public.cl_line(alice);
  perform test_assert(r = format('1.5,%s,0,%s', earned, earned), 'earned from approved days only: ' || r);

  perform test_as(alice);
  perform public.apply_worker_advance('f4000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001',
    '77000000-0000-0000-0000-000000000001', current_date - 2, 50000, null, null);
  execute 'reset role';

  r := public.cl_try(dave, format(pay, 'e5000000-0000-0000-0000-000000000001', raju, 30000));
  perform test_assert(r = 'ok 1', 'the site''s accountant records a payment: ' || r);
  r := public.cl_try(dave, format(pay, 'e5000000-0000-0000-0000-000000000001', raju, 30000));
  perform test_assert(r = 'ok 1', 'a replay is accepted: ' || r);
  r := public.cl_line(alice);
  perform test_assert(r = format('1.5,%s,80000,%s', earned, earned - 80000), 'paid is the payment once plus the advance: ' || r);
  perform test_assert(
    (select category || ',' || source from public.cash_entries where id = 'e5000000-0000-0000-0000-000000000001') = 'wages,office',
    'the payment is an office wages entry in the cash book');

  r := public.cl_try(dave, format(pay, 'e5000000-0000-0000-0000-000000000001', raju, 40000));
  perform test_assert(r = '23505', 'the same id with another amount is refused: ' || r);
  r := public.cl_try(dave, format(pay, 'e5000000-0000-0000-0000-000000000001', imran, 30000));
  perform test_assert(r = '23505', 'a payment cannot move to another contractor: ' || r);

  -- A plain cash entry is not turned into a contractor payment.
  perform test_as(alice);
  perform public.apply_cash_entry('e5000000-0000-0000-0000-000000000002', '51000000-0000-0000-0000-000000000001',
    current_date - 1, 'wages', 30000, 'part', null, 'office');
  execute 'reset role';
  r := public.cl_try(alice, format(pay, 'e5000000-0000-0000-0000-000000000002', raju, 30000));
  perform test_assert(r = '23505', 'an existing cash entry cannot be claimed: ' || r);

  r := public.cl_try(bob, format(pay, 'e5000000-0000-0000-0000-000000000003', raju, 100));
  perform test_assert(r = '42501', 'a supervisor cannot pay: ' || r);
  r := public.cl_try(carol, format(pay, 'e5000000-0000-0000-0000-000000000003', raju, 100));
  perform test_assert(r = '42501', 'a project manager cannot pay: ' || r);
  r := public.cl_try(eve, format(pay, 'e5000000-0000-0000-0000-000000000003', raju, 100));
  perform test_assert(r = '42501', 'another organisation cannot pay: ' || r);
  r := public.cl_try(alice, format(pay, 'e5000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-0000000000b1', 100));
  perform test_assert(r = '42501', 'another organisation''s contractor is refused: ' || r);
  r := public.cl_try(bob, ledger);
  perform test_assert(r = '42501', 'a supervisor has no ledger: ' || r);
  r := public.cl_try(carol, ledger);
  perform test_assert(r = '42501', 'a project manager has no ledger: ' || r);
  r := public.cl_try(eve, ledger);
  perform test_assert(r = '42501', 'another organisation has no ledger: ' || r);
  r := public.cl_try(bob, $q$select 1 from public.contractor_payment_lines$q$);
  perform test_assert(r = 'ok 0', 'a supervisor reads no payment rows: ' || r);

  -- Append-only, and no direct insert.
  r := public.cl_try(alice, $q$delete from public.contractor_payments$q$);
  perform test_assert(r = '42501', 'nobody deletes a payment: ' || r);
  begin
    update public.contractor_payments set contractor_id = imran;
    r := 'ok';
  exception when others then r := sqlstate;
  end;
  perform test_assert(r = '42501', 'not even the table owner rewrites a payment: ' || r);

  -- A hidden user: working days, no amounts, no payment rows.
  perform test_as(alice);
  perform public.set_hide_amounts('aaaaaaaa-0000-0000-0000-000000000001', dave, true);
  execute 'reset role';
  r := public.cl_line(dave);
  perform test_assert(r = '1.5,-,-,-', 'a hidden user sees days only: ' || r);
  r := public.cl_try(dave, $q$select 1 from public.contractor_payment_lines$q$);
  perform test_assert(r = 'ok 0', 'a hidden user reads no payment rows: ' || r);
  r := public.cl_try(dave, format(pay, 'e5000000-0000-0000-0000-000000000003', raju, 100));
  perform test_assert(r = '42501', 'a hidden user cannot pay from the ledger: ' || r);

  -- Cancelling the cash entry takes the payment off.
  perform test_as(alice);
  perform public.apply_cash_entry('e5000000-0000-0000-0000-000000000004', '51000000-0000-0000-0000-000000000001',
    current_date - 1, 'wages', 30000, null, 'e5000000-0000-0000-0000-000000000001', 'office');
  execute 'reset role';
  r := public.cl_line(alice);
  perform test_assert(r = format('1.5,%s,50000,%s', earned, earned - 50000), 'a cancelled payment is not paid: ' || r);
  perform test_as(alice);
  perform test_assert(
    (select cancelled from public.contractor_payment_lines where id = 'e5000000-0000-0000-0000-000000000001'),
    'the payment shows as cancelled');
  execute 'reset role';
end $$;

select 'contractor ledger assertions passed' as result;
rollback;
