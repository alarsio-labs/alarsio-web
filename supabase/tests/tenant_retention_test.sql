begin;

insert into auth.users(id, email) values ('a0000000-0000-0000-0000-00000000000a', 'owner@example.test');
insert into public.organizations(id, name, created_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Closed fixture', 'a0000000-0000-0000-0000-00000000000a'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Active fixture', 'a0000000-0000-0000-0000-00000000000a');
insert into public.memberships(org_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', 'owner'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-00000000000a', 'owner');
insert into public.sites(id, org_id, name, address, latitude, longitude, created_by) values
  ('51000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'One', 'Fixture one', 25, 77, 'a0000000-0000-0000-0000-00000000000a'),
  ('51000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002', 'Two', 'Fixture two', 25, 77, 'a0000000-0000-0000-0000-00000000000a');
insert into public.cash_entries(org_id, site_id, entry_date, category, amount_paise, recorded_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', current_date, 'received', 1000, 'a0000000-0000-0000-0000-00000000000a'),
  ('bbbbbbbb-0000-0000-0000-000000000002', '51000000-0000-0000-0000-000000000002', current_date, 'received', 1500, 'a0000000-0000-0000-0000-00000000000a');
insert into public.parties(id, org_id, name, created_by) values
  ('d1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Closed party', 'a0000000-0000-0000-0000-00000000000a'),
  ('d1000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002', 'Active party', 'a0000000-0000-0000-0000-00000000000a');
insert into public.party_entries(id, org_id, site_id, party_id, entry_date, kind, amount_paise, recorded_by) values
  ('e1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', current_date, 'bill', 2000, 'a0000000-0000-0000-0000-00000000000a'),
  ('e1000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002', '51000000-0000-0000-0000-000000000002', 'd1000000-0000-0000-0000-000000000002', current_date, 'bill', 2500, 'a0000000-0000-0000-0000-00000000000a');
insert into public.party_entries(id, org_id, site_id, party_id, entry_date, kind, amount_paise, reverses_id, recorded_by) values
  ('e1000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', current_date, 'bill', 2000, 'e1000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a');

insert into public.cash_entries(id, org_id, site_id, entry_date, category, amount_paise, source, recorded_by) values
  ('c1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', current_date, 'other', 3000, 'office', 'a0000000-0000-0000-0000-00000000000a'),
  ('c1000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002', '51000000-0000-0000-0000-000000000002', current_date, 'other', 3500, 'office', 'a0000000-0000-0000-0000-00000000000a');
insert into public.party_entries(id, org_id, site_id, party_id, entry_date, kind, amount_paise, recorded_by) values
  ('e1000000-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', current_date, 'payment', 3000, 'a0000000-0000-0000-0000-00000000000a'),
  ('e1000000-0000-0000-0000-0000000000a2', 'bbbbbbbb-0000-0000-0000-000000000002', '51000000-0000-0000-0000-000000000002', 'd1000000-0000-0000-0000-000000000002', current_date, 'payment', 3500, 'a0000000-0000-0000-0000-00000000000a');
-- A request is never more than what is owed, so each party is owed something first.
insert into public.party_entries(id, org_id, site_id, party_id, entry_date, kind, amount_paise, recorded_by) values
  ('e1000000-0000-0000-0000-0000000000b1', 'aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', current_date, 'bill', 6000, 'a0000000-0000-0000-0000-00000000000a'),
  ('e1000000-0000-0000-0000-0000000000b2', 'bbbbbbbb-0000-0000-0000-000000000002', '51000000-0000-0000-0000-000000000002', 'd1000000-0000-0000-0000-000000000002', current_date, 'bill', 7000, 'a0000000-0000-0000-0000-00000000000a');
insert into public.payment_requests(id, org_id, site_id, party_id, amount_paise, status, requested_by, reviewed_by, reviewed_at, cash_entry_id, party_entry_id) values
  ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 3000, 'paid', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-00000000000a', now(), 'c1000000-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-0000000000a1'),
  ('f1000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002', '51000000-0000-0000-0000-000000000002', 'd1000000-0000-0000-0000-000000000002', 3500, 'paid', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-00000000000a', now(), 'c1000000-0000-0000-0000-000000000002', 'e1000000-0000-0000-0000-0000000000a2');
insert into public.money_photos(id, org_id, site_id, request_id, storage_path, size_bytes, content_type, uploaded_by) values
  ('f2000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001/51000000-0000-0000-0000-000000000001/f1000000-0000-0000-0000-000000000001/f2000000-0000-0000-0000-000000000001.jpg', 1, 'image/jpeg', 'a0000000-0000-0000-0000-00000000000a'),
  ('f2000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002', '51000000-0000-0000-0000-000000000002', 'f1000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002/51000000-0000-0000-0000-000000000002/f1000000-0000-0000-0000-000000000002/f2000000-0000-0000-0000-000000000002.jpg', 1, 'image/jpeg', 'a0000000-0000-0000-0000-00000000000a');
insert into public.org_modules(org_id, module, enabled) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'store', true),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'store', true);
-- One checked edit per organisation (any audit event will do here).
insert into public.edit_reviews(org_id, audit_id, checked_by)
  select org_id, min(id), 'a0000000-0000-0000-0000-00000000000a' from public.audit_log where table_name = 'cash_entries' group by org_id;
do $$
declare
  v_closed uuid := 'aaaaaaaa-0000-0000-0000-000000000001';
  v_open uuid := 'bbbbbbbb-0000-0000-0000-000000000002';
  v_user uuid := 'a0000000-0000-0000-0000-00000000000a';
  v_blocked boolean := false;
begin
  perform test_assert(not has_table_privilege('authenticated', 'public.tenant_closures', 'SELECT')
    and not has_function_privilege('authenticated', 'public.record_tenant_closure(uuid)', 'execute')
    and not has_function_privilege('authenticated', 'public.purge_closed_tenant(uuid)', 'execute')
    and not has_function_privilege('anon', 'public.run_tenant_retention()', 'execute'), 'closure is operator-only');

  perform public.record_tenant_closure(v_closed);
  perform public.record_tenant_closure(v_closed);
  perform test_as(v_user);
  perform test_assert(not exists (select 1 from public.organizations where id = v_closed), 'closed tenant access is revoked');
  perform test_assert(exists (select 1 from public.organizations where id = v_open), 'the other tenant is still visible');
  reset role;
  perform set_config('request.jwt.claim.sub', '', true);

  perform test_assert(not public.purge_closed_tenant(v_closed), 'recent closures are not purged early');
  update public.tenant_closures set closed_at = now() - interval '89 days' where org_id = v_closed;
  insert into storage.objects(bucket_id, name) values ('report-photos', v_closed::text || '/test.jpg');
  perform test_assert(public.run_tenant_retention() = 0, 'purge waits for Storage object removal');
  -- The shim only has metadata. Production object removal uses Storage, not SQL.
  delete from storage.objects where bucket_id = 'report-photos' and name = v_closed::text || '/test.jpg';
  insert into storage.objects(bucket_id, name) values ('money-photos', v_closed::text || '/test.jpg');
  perform test_assert(public.run_tenant_retention() = 0, 'purge waits for money photo removal');
  delete from storage.objects where bucket_id = 'money-photos' and name = v_closed::text || '/test.jpg';
  perform test_assert(public.run_tenant_retention() = 1, 'eligible tenant purged once');
  perform test_assert(public.run_tenant_retention() = 0, 'retry is idempotent');
  perform test_assert(not exists (select 1 from public.organizations where id = v_closed)
    and not exists (select 1 from public.cash_entries where org_id = v_closed)
    and exists (select 1 from public.cash_entries where org_id = v_open), 'purge only removed the closed tenant');
  perform test_assert(not exists (select 1 from public.party_entries where org_id = v_closed)
    and not exists (select 1 from public.parties where org_id = v_closed)
    and exists (select 1 from public.party_entries where org_id = v_open)
    and exists (select 1 from public.parties where org_id = v_open), 'the purge removed the closed tenant''s parties and bills, and only those');
  perform test_assert(not exists (select 1 from public.payment_requests where org_id = v_closed)
    and exists (select 1 from public.payment_requests where org_id = v_open), 'the purge removed the closed tenant''s payment requests, and only those');
  perform test_assert(not exists (select 1 from public.money_photos where org_id = v_closed)
    and exists (select 1 from public.money_photos where org_id = v_open), 'the purge removed the closed tenant''s money photos, and only those');
  perform test_assert(not exists (select 1 from public.org_modules where org_id = v_closed)
    and exists (select 1 from public.org_modules where org_id = v_open), 'the purge removed the closed tenant''s module switches, and only those');
  perform test_assert(not exists (select 1 from public.edit_reviews where org_id = v_closed)
    and exists (select 1 from public.edit_reviews where org_id = v_open), 'the purge removed the closed tenant''s checks, and only those');
  perform test_assert(exists (select 1 from public.audit_log where org_id = v_closed and table_name = 'cash_entries'
    and old_data ->> 'amount_paise' = '1000'), 'minimized audit retains the amount');
  begin
    delete from public.cash_entries where org_id = v_open;
  exception when insufficient_privilege then v_blocked := true;
  end;
  perform test_assert(v_blocked, 'active ledger remains append-only');
  v_blocked := false;
  begin
    delete from public.party_entries where org_id = v_open;
  exception when insufficient_privilege then v_blocked := true;
  end;
  perform test_assert(v_blocked, 'the active party ledger remains append-only');
end $$;

rollback;
