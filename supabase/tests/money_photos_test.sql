-- Photos of bills and payment requests: the table, sync_money_photos() through sync_push and the
-- money-photos bucket (ADR-088). Rows are read back, never assumed. Shim style, no pgTAP.
begin;

-- Org A: alice owner, carol PM, bob supervisor (site 1), frank supervisor (site 2 only),
-- dave accountant (site 1), gina a second supervisor of site 1. Org B: eve owner.
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@x'),
  ('b0000000-0000-0000-0000-00000000000b', 'bob@x'),
  ('c0000000-0000-0000-0000-00000000000c', 'carol@x'),
  ('d0000000-0000-0000-0000-00000000000d', 'dave@x'),
  ('e0000000-0000-0000-0000-00000000000e', 'eve@x'),
  ('f0000000-0000-0000-0000-00000000000f', 'frank@x'),
  ('90000000-0000-0000-0000-000000000009', 'gina@x');
insert into public.organizations (id, name, created_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Org A', 'a0000000-0000-0000-0000-00000000000a'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Org B', 'e0000000-0000-0000-0000-00000000000e');
insert into public.memberships (org_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', 'owner'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000c', 'project_manager'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'supervisor'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000d', 'accountant'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-00000000000f', 'supervisor'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000009', 'supervisor'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-00000000000e', 'owner');
insert into public.sites (id, org_id, name, address, latitude, longitude, created_by) values
  ('51000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Site 1', 'x', 19.0, 73.0, 'a0000000-0000-0000-0000-00000000000a'),
  ('51000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'Site 2', 'x', 19.1, 73.1, 'a0000000-0000-0000-0000-00000000000a');
insert into public.site_assignments (org_id, site_id, user_id, assigned_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-00000000000a'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000002', 'f0000000-0000-0000-0000-00000000000f', 'a0000000-0000-0000-0000-00000000000a'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000d', 'a0000000-0000-0000-0000-00000000000a'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000009', 'a0000000-0000-0000-0000-00000000000a');
insert into public.parties (id, org_id, name, created_by) values
  ('d1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Sharma Traders', 'a0000000-0000-0000-0000-00000000000a');

-- bob's bill (b1), his second bill (b2), a payment (b3), and the row cancelling b2 (b4).
insert into public.party_entries (id, org_id, site_id, party_id, entry_date, kind, amount_paise, reverses_id, recorded_by) values
  ('b1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001',
   'd1000000-0000-0000-0000-000000000001', current_date - 5, 'bill', 100000, null, 'b0000000-0000-0000-0000-00000000000b'),
  ('b1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001',
   'd1000000-0000-0000-0000-000000000001', current_date - 5, 'bill', 5000, null, 'b0000000-0000-0000-0000-00000000000b'),
  ('b1000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001',
   'd1000000-0000-0000-0000-000000000001', current_date - 4, 'payment', 1000, null, 'b0000000-0000-0000-0000-00000000000b');
insert into public.party_entries (id, org_id, site_id, party_id, entry_date, kind, amount_paise, reverses_id, recorded_by) values
  ('b1000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001',
   'd1000000-0000-0000-0000-000000000001', current_date - 5, 'bill', 5000, 'b1000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-00000000000b');
-- bob's payment request (f1).
insert into public.payment_requests (id, org_id, site_id, party_id, amount_paise, requested_by) values
  ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001',
   'd1000000-0000-0000-0000-000000000001', 2000, 'b0000000-0000-0000-0000-00000000000b');

create function public.mp_path(p_parent text, p_photo text) returns text language sql as $$
  select 'aaaaaaaa-0000-0000-0000-000000000001/51000000-0000-0000-0000-000000000001/'
         || p_parent || '/' || p_photo || '.jpg'
$$;

create function public.mp_payload(p_field text, p_parent text, p_photo text, p_over jsonb default '{}')
returns jsonb language sql as $$
  select jsonb_build_object(p_field, p_parent, 'storage_path', public.mp_path(p_parent, p_photo),
                            'size_bytes', 1000, 'content_type', 'image/jpeg') || p_over
$$;

-- One photo through sync_push as a user: 'verdict / reason'.
create function public.mp_push(p_uid uuid, p_id uuid, p_payload jsonb) returns text language plpgsql as $$
declare r jsonb;
begin
  perform test_as(p_uid);
  r := public.sync_push(jsonb_build_object('version', 1, 'device_id', 'd1', 'records',
         jsonb_build_array(jsonb_build_object('entity', 'money_photos', 'record_id', p_id, 'payload', p_payload))));
  execute 'reset role';
  return (r -> 'results' -> 0 ->> 'verdict') || ' / ' || coalesce(r -> 'results' -> 0 ->> 'reason', '');
end $$;

-- Run one statement as a user. Returns the number of rows it touched, or the SQLSTATE.
create function public.mp_sql(p_uid uuid, p_sql text) returns text language plpgsql as $$
declare v_n bigint;
begin
  perform test_as(p_uid);
  execute p_sql;
  get diagnostics v_n = row_count;
  execute 'reset role';
  return v_n::text;
exception when others then
  execute 'reset role';
  return sqlstate;
end $$;

-- --------------------------------------------------------------- structure
do $$ begin
  perform test_assert(
    (select relrowsecurity from pg_class where oid = 'public.money_photos'::regclass),
    'RLS is enabled on money_photos');
  perform test_assert(
    not has_table_privilege('authenticated', 'public.money_photos', 'UPDATE')
    and not has_table_privilege('authenticated', 'public.money_photos', 'DELETE')
    and not has_table_privilege('authenticated', 'public.money_photos', 'TRUNCATE')
    and not has_table_privilege('anon', 'public.money_photos', 'SELECT'),
    'photos are append-only and closed to anon');
  perform test_assert(
    (select not public and file_size_limit = 10485760 from storage.buckets where id = 'money-photos'),
    'the bucket is private with a 10 MB limit');
end $$;

-- ------------------------------------------------------------------ adding
do $$
declare
  alice uuid := 'a0000000-0000-0000-0000-00000000000a';
  bob   uuid := 'b0000000-0000-0000-0000-00000000000b';
  b1    text := 'b1000000-0000-0000-0000-000000000001';
  f1    text := 'f1000000-0000-0000-0000-000000000001';
  p1    text := 'e1000000-0000-0000-0000-000000000001';
  p2    text := 'e1000000-0000-0000-0000-000000000002';
  p3    text := 'e1000000-0000-0000-0000-000000000003';
  p4    text := 'e1000000-0000-0000-0000-000000000004';
  r1    text := 'e1000000-0000-0000-0000-0000000000f1';
  other uuid;
  v     text;
begin
  v := mp_push(bob, p1::uuid, mp_payload('bill_id', b1, p1));
  perform test_assert(v = 'accepted / ', 'a supervisor adds a photo to their bill: ' || v);
  v := mp_push(bob, p1::uuid, mp_payload('bill_id', b1, p1));
  perform test_assert(v = 'accepted / ', 'a replay is accepted: ' || v);
  v := mp_push(bob, p1::uuid, mp_payload('bill_id', b1, p1, '{"size_bytes": 2000}'));
  perform test_assert(v = 'conflict / duplicate', 'the same id with other content is a conflict: ' || v);
  v := mp_push(bob, r1::uuid, mp_payload('request_id', f1, r1));
  perform test_assert(v = 'accepted / ', 'a supervisor adds a photo to their request: ' || v);
  perform test_assert(
    (select count(*) from public.money_photos
      where uploaded_by = bob and org_id = 'aaaaaaaa-0000-0000-0000-000000000001'
        and site_id = '51000000-0000-0000-0000-000000000001') = 2,
    'site and organisation come from the bill or request');

  -- Another person who can read the bill still cannot add to it: gina, dave, alice.
  foreach other in array array['90000000-0000-0000-0000-000000000009',
                               'd0000000-0000-0000-0000-00000000000d', alice]::uuid[] loop
    v := mp_push(other, p2::uuid, mp_payload('bill_id', b1, p2));
    perform test_assert(v = 'rejected / permission_denied', 'only the recorder adds to a bill: ' || v);
    v := mp_push(other, p2::uuid, mp_payload('request_id', f1, p2));
    perform test_assert(v = 'rejected / permission_denied', 'only the requester adds to a request: ' || v);
  end loop;
  -- Those who cannot see it learn nothing: carol, frank, eve.
  foreach other in array array['c0000000-0000-0000-0000-00000000000c', 'f0000000-0000-0000-0000-00000000000f',
                               'e0000000-0000-0000-0000-00000000000e']::uuid[] loop
    v := mp_push(other, p2::uuid, mp_payload('bill_id', b1, p2));
    perform test_assert(v = 'retryable_error / missing_parent', 'an unseen bill looks missing: ' || v);
  end loop;

  v := mp_push(bob, p2::uuid, mp_payload('bill_id', 'b1000000-0000-0000-0000-000000000099', p2));
  perform test_assert(v = 'retryable_error / missing_parent', 'a bill not sent yet: ' || v);
  v := mp_push(bob, p2::uuid, mp_payload('bill_id', b1, p2, jsonb_build_object('request_id', f1)));
  perform test_assert(v = 'rejected / invalid_input', 'not both a bill and a request: ' || v);
  v := mp_push(bob, p2::uuid, mp_payload('bill_id', b1, p2) - 'size_bytes');
  perform test_assert(v = 'rejected / invalid_input', 'a missing field: ' || v);
  v := mp_push(bob, p2::uuid, mp_payload('bill_id', b1, p3));
  perform test_assert(v = 'rejected / invalid_input', 'the path must name the photo: ' || v);
  v := mp_push(bob, p2::uuid, mp_payload('bill_id', b1, p2, '{"size_bytes": 10485761}'));
  perform test_assert(v = 'rejected / invalid_input', 'over 10 MB: ' || v);
  -- A payment row and a cancelling row are not bills.
  v := mp_push(bob, p2::uuid, mp_payload('bill_id', 'b1000000-0000-0000-0000-000000000003', p2));
  perform test_assert(v = 'rejected / permission_denied', 'no photo on a payment: ' || v);
  v := mp_push(bob, p2::uuid, mp_payload('bill_id', 'b1000000-0000-0000-0000-000000000004', p2));
  perform test_assert(v = 'rejected / permission_denied', 'no photo on a cancelling row: ' || v);

  v := mp_push(bob, p2::uuid, mp_payload('bill_id', b1, p2));
  perform test_assert(v = 'accepted / ', 'second photo: ' || v);
  v := mp_push(bob, p3::uuid, mp_payload('bill_id', b1, p3));
  perform test_assert(v = 'accepted / ', 'third photo: ' || v);
  v := mp_push(bob, p4::uuid, mp_payload('bill_id', b1, p4));
  perform test_assert(v = 'rejected / invalid_input', 'a fourth photo is refused: ' || v);
  v := mp_push(bob, p3::uuid, mp_payload('bill_id', b1, p3));
  perform test_assert(v = 'accepted / ', 'a replay at the limit is still accepted: ' || v);
  perform test_assert((select count(*) from public.money_photos) = 4, 'only the accepted photos are stored');

  v := mp_sql(bob, format(
    'insert into public.money_photos (id, org_id, site_id, request_id, storage_path, size_bytes, content_type, uploaded_by)
     values (%L, %L, %L, %L, %L, 1, %L, %L)', p4, 'aaaaaaaa-0000-0000-0000-000000000001',
    '51000000-0000-0000-0000-000000000001', f1, mp_path(f1, p4), 'image/jpeg', alice));
  perform test_assert(v = '42501', 'nobody uploads under another name: ' || v);
  perform test_assert(
    exists (select 1 from public.audit_log where table_name = 'money_photos'
             and org_id = 'aaaaaaaa-0000-0000-0000-000000000001'),
    'adding a photo is audited');
end $$;

-- ----------------------------------------------------------------- the files
do $$
declare
  bob  uuid := 'b0000000-0000-0000-0000-00000000000b';
  p1   text := mp_path('b1000000-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001');
  put  text := 'insert into storage.objects (bucket_id, name) values (%L, %L)';
  who  uuid;
  v    text;
begin
  v := mp_sql('90000000-0000-0000-0000-000000000009', format(put, 'money-photos', p1));
  perform test_assert(v = '42501', 'a colleague cannot upload the file for bob''s row: ' || v);
  v := mp_sql(bob, format(put, 'money-photos', p1 || '.x'));
  perform test_assert(v = '42501', 'no upload without a row at that path: ' || v);
  v := mp_sql(bob, format(put, 'report-photos', p1));
  perform test_assert(v = '42501', 'a money photo does not go in the report bucket: ' || v);
  v := mp_sql(bob, format(put, 'money-photos', p1));
  perform test_assert(v = '1', 'bob uploads his own file: ' || v);

  -- The same people read the file and the row: alice, bob, dave, gina.
  foreach who in array array['a0000000-0000-0000-0000-00000000000a', bob, 'd0000000-0000-0000-0000-00000000000d',
                             '90000000-0000-0000-0000-000000000009']::uuid[] loop
    v := mp_sql(who, 'select 1 from public.money_photos');
    perform test_assert(v = '4', 'sees the rows: ' || who || ' ' || v);
    v := mp_sql(who, 'select 1 from storage.objects');
    perform test_assert(v = '1', 'sees the file: ' || who || ' ' || v);
  end loop;
  -- carol (PM), frank (other site), eve (other organisation).
  foreach who in array array['c0000000-0000-0000-0000-00000000000c', 'f0000000-0000-0000-0000-00000000000f',
                             'e0000000-0000-0000-0000-00000000000e']::uuid[] loop
    v := mp_sql(who, 'select 1 from public.money_photos');
    perform test_assert(v = '0', 'sees no rows: ' || who || ' ' || v);
    v := mp_sql(who, 'select 1 from storage.objects');
    perform test_assert(v = '0', 'sees no file: ' || who || ' ' || v);
  end loop;

  v := mp_sql(bob, 'delete from storage.objects');
  perform test_assert((select count(*) from storage.objects) = 1, 'no client removes a stored file: ' || v);
  v := mp_sql(bob, 'delete from public.money_photos');
  perform test_assert(v = '42501', 'no client deletes a photo row: ' || v);
  begin
    update public.money_photos set size_bytes = 1;
    perform test_assert(false, 'an update must be refused');
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.money_photos;
    perform test_assert(false, 'a delete must be refused');
  exception when insufficient_privilege then null;
  end;
end $$;

-- ------------------------------------------------------------ access removed
delete from public.site_assignments where user_id = 'b0000000-0000-0000-0000-00000000000b';

do $$
declare
  bob uuid := 'b0000000-0000-0000-0000-00000000000b';
  p5  text := 'e1000000-0000-0000-0000-000000000005';
  v   text;
begin
  v := mp_push(bob, p5::uuid, mp_payload('request_id', 'f1000000-0000-0000-0000-000000000001', p5));
  perform test_assert(v = 'rejected / permission_denied', 'no photo after losing the site: ' || v);
  v := mp_sql(bob, 'select 1 from public.money_photos');
  perform test_assert(v = '0', 'and no reading either: ' || v);
  v := mp_sql(bob, 'select 1 from storage.objects');
  perform test_assert(v = '0', 'nor the file: ' || v);
end $$;

rollback;
