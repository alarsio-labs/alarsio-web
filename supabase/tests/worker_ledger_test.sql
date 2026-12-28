-- worker_ledger (#470): earned from approved days, paid from advances, only the sites the
-- caller can see, who may read it, and a hidden user. No pgTAP.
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
  ('51000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Site 1', 'x', 19.0, 73.0, 'a0000000-0000-0000-0000-00000000000a'),
  ('52000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'Site 2', 'x', 19.0, 73.0, 'a0000000-0000-0000-0000-00000000000a');
insert into public.site_assignments (org_id, site_id, user_id, assigned_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-00000000000a'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000d', 'a0000000-0000-0000-0000-00000000000a');
insert into public.workers (id, org_id, code, full_name, trade, pay_type, created_by) values
  ('77000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'W-001', 'Ravi', 'mason', 'daily', 'a0000000-0000-0000-0000-00000000000a');
insert into public.worker_site_assignments (org_id, worker_id, site_id, assigned_by, assigned_at) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '77000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', now() - interval '30 days'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '77000000-0000-0000-0000-000000000001', '52000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-00000000000a', now() - interval '30 days');
insert into public.worker_wage_rates (org_id, worker_id, rate, effective_from, created_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '77000000-0000-0000-0000-000000000001', 500, current_date - 30, 'a0000000-0000-0000-0000-00000000000a');

-- One approved full day on each site.
insert into public.attendance_days (org_id, site_id, attendance_date, recorded_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', current_date - 2, 'b0000000-0000-0000-0000-00000000000b'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '52000000-0000-0000-0000-000000000002', current_date - 3, 'a0000000-0000-0000-0000-00000000000a');
insert into public.attendance_entries (org_id, site_id, attendance_date, worker_id, status, overtime_hours, recorded_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', current_date - 2, '77000000-0000-0000-0000-000000000001', 'present', 0, 'b0000000-0000-0000-0000-00000000000b'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '52000000-0000-0000-0000-000000000002', current_date - 3, '77000000-0000-0000-0000-000000000001', 'present', 0, 'a0000000-0000-0000-0000-00000000000a');
update public.attendance_days
   set status = 'approved', reviewed_by = 'a0000000-0000-0000-0000-00000000000a', reviewed_at = now()
 where org_id = 'aaaaaaaa-0000-0000-0000-000000000001';

-- The totals a user sees: days, earned, paid. Or the SQLSTATE of the refusal.
create function public.wl_total(p_uid uuid) returns text language plpgsql as $$
declare v text;
begin
  perform test_as(p_uid);
  select concat_ws(',', trim_scale(sum(l.working_days)), coalesce(sum(l.earned_paise)::text, '-'),
                   coalesce(sum(l.paid_paise)::text, '-'))
    into v
    from public.worker_ledger('aaaaaaaa-0000-0000-0000-000000000001', '77000000-0000-0000-0000-000000000001') l;
  execute 'reset role';
  return v;
exception when others then
  execute 'reset role';
  return sqlstate;
end $$;

do $$
declare
  alice constant uuid := 'a0000000-0000-0000-0000-00000000000a';
  bob   constant uuid := 'b0000000-0000-0000-0000-00000000000b';
  carol constant uuid := 'c0000000-0000-0000-0000-00000000000c';
  dave  constant uuid := 'd0000000-0000-0000-0000-00000000000d';
  eve   constant uuid := 'e0000000-0000-0000-0000-00000000000e';
  r text;
begin
  r := public.wl_total(alice);
  perform test_assert(r = '2,100000,0', 'the owner sees both sites: ' || r);

  perform test_as(alice);
  perform public.apply_worker_advance('f4000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001',
    '77000000-0000-0000-0000-000000000001', current_date - 2, 30000, null, null);
  perform public.apply_worker_advance('f4000000-0000-0000-0000-000000000002', '52000000-0000-0000-0000-000000000002',
    '77000000-0000-0000-0000-000000000001', current_date - 3, 10000, null, null);
  perform public.apply_worker_advance('f4000000-0000-0000-0000-000000000003', '52000000-0000-0000-0000-000000000002',
    '77000000-0000-0000-0000-000000000001', current_date - 3, 10000, null, 'f4000000-0000-0000-0000-000000000002');
  execute 'reset role';

  r := public.wl_total(alice);
  perform test_assert(r = '2,100000,30000', 'a cancelled advance is not paid: ' || r);
  r := public.wl_total(dave);
  perform test_assert(r = '1,50000,30000', 'an accountant sees only their site: ' || r);

  r := public.wl_total(bob);
  perform test_assert(r = '42501', 'a supervisor has no ledger: ' || r);
  r := public.wl_total(carol);
  perform test_assert(r = '42501', 'a project manager has no ledger: ' || r);
  r := public.wl_total(eve);
  perform test_assert(r = '42501', 'another organisation has no ledger: ' || r);

  perform test_as(alice);
  perform public.set_hide_amounts('aaaaaaaa-0000-0000-0000-000000000001', dave, true);
  execute 'reset role';
  r := public.wl_total(dave);
  perform test_assert(r = '1,-,-', 'a hidden user sees days only: ' || r);
end $$;

select 'worker ledger assertions passed' as result;
rollback;
