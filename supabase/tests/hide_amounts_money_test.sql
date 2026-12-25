-- Hide rates and amounts per user (#406, ADR-089): cash, advances, bills, payment requests and
-- photos. A hidden user reads none of them and can still record all of them.
begin;

-- Org A: alice owner, bob supervisor and dave accountant, both on site 1.
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@x'),
  ('b0000000-0000-0000-0000-00000000000b', 'bob@x'),
  ('d0000000-0000-0000-0000-00000000000d', 'dave@x');
insert into public.organizations (id, name, created_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Org A', 'a0000000-0000-0000-0000-00000000000a');
insert into public.memberships (org_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', 'owner'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'supervisor'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000d', 'accountant');
insert into public.sites (id, org_id, name, address, latitude, longitude, created_by) values
  ('51000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Site 1', 'x', 19.0, 73.0, 'a0000000-0000-0000-0000-00000000000a');
insert into public.site_assignments (org_id, site_id, user_id, assigned_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-00000000000a'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000d', 'a0000000-0000-0000-0000-00000000000a');
insert into public.workers (id, org_id, code, full_name, trade, pay_type, created_by) values
  ('77000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'W-001', 'Ravi', 'mason', 'daily', 'a0000000-0000-0000-0000-00000000000a');
insert into public.worker_site_assignments (org_id, worker_id, site_id, assigned_by, assigned_at) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '77000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', now() - interval '30 days');
insert into public.parties (id, org_id, name, created_by) values
  ('d1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Sharma Traders', 'a0000000-0000-0000-0000-00000000000a');

-- One record through sync_push as a user: the verdict.
create function public.hm_push(p_uid uuid, p_entity text, p_id uuid, p_payload jsonb) returns text language plpgsql as $$
declare r jsonb;
begin
  perform test_as(p_uid);
  r := public.sync_push(jsonb_build_object('version', 1, 'device_id', 'd1', 'records',
         jsonb_build_array(jsonb_build_object('entity', p_entity, 'record_id', p_id, 'payload', p_payload))));
  execute 'reset role';
  return r -> 'results' -> 0 ->> 'verdict';
end $$;

-- Run one statement as a user: 'ok' or the SQLSTATE.
create function public.hm_try(p_user uuid, p_sql text) returns text language plpgsql as $$
declare s text := 'ok';
begin
  perform test_as(p_user);
  begin execute p_sql; exception when others then s := sqlstate; end;
  execute 'reset role';
  return s;
end $$;

-- Rows a user reads, per relation, photos and files last.
create function public.hm_reads(p_user uuid) returns text language plpgsql as $$
declare v_rel text; v_n bigint; v_out text[] := '{}';
begin
  perform test_as(p_user);
  foreach v_rel in array array['cash_entries', 'cash_book_totals', 'cash_book_days', 'worker_advances',
    'worker_advance_lines', 'worker_advance_totals', 'party_entries', 'party_ledger_lines',
    'party_balances', 'payment_requests', 'payment_request_status', 'money_photos'] loop
    execute format('select count(*) from public.%I', v_rel) into v_n;
    v_out := v_out || v_n::text;
  end loop;
  select count(*) into v_n from storage.objects where bucket_id = 'money-photos';
  v_out := v_out || v_n::text;
  execute 'reset role';
  return array_to_string(v_out, ',');
end $$;

create function public.hm_path(p_bill uuid, p_photo uuid) returns text language sql as $$
  select 'aaaaaaaa-0000-0000-0000-000000000001/51000000-0000-0000-0000-000000000001/'
         || p_bill || '/' || p_photo || '.jpg'
$$;

create function public.hm_photo(p_uid uuid, p_bill uuid, p_photo uuid) returns text language sql as $$
  select public.hm_push(p_uid, 'money_photos', p_photo, jsonb_build_object(
    'bill_id', p_bill, 'storage_path', public.hm_path(p_bill, p_photo),
    'size_bytes', 1000, 'content_type', 'image/jpeg'));
$$;

create function public.hm_file(p_uid uuid, p_bill uuid, p_photo uuid) returns text language sql as $$
  select public.hm_try(p_uid, format('insert into storage.objects (bucket_id, name) values (''money-photos'', %L)',
    public.hm_path(p_bill, p_photo)));
$$;

do $$
declare
  alice uuid := 'a0000000-0000-0000-0000-00000000000a';
  bob   uuid := 'b0000000-0000-0000-0000-00000000000b';
  dave  uuid := 'd0000000-0000-0000-0000-00000000000d';
  v_org constant text := 'aaaaaaaa-0000-0000-0000-000000000001';
  v_site constant text := '51000000-0000-0000-0000-000000000001';
  v_cash jsonb;
  v_adv  jsonb;
  v_bill jsonb;
  v_req  jsonb;
begin
  v_cash := jsonb_build_object('site_id', v_site, 'entry_date', current_date - 1, 'category', 'food', 'amount_paise', 500);
  v_adv  := jsonb_build_object('site_id', v_site, 'worker_id', '77000000-0000-0000-0000-000000000001', 'paid_on', current_date - 1, 'amount_paise', 700);
  v_bill := jsonb_build_object('site_id', v_site, 'party_id', 'd1000000-0000-0000-0000-000000000001', 'entry_date', current_date - 1, 'amount_paise', 100000);
  v_req  := jsonb_build_object('site_id', v_site, 'party_id', 'd1000000-0000-0000-0000-000000000001', 'amount_paise', 2000);

  perform test_assert(hm_push(bob, 'cash_entries', 'c1000000-0000-0000-0000-000000000001', v_cash) = 'accepted', 'cash');
  perform test_assert(hm_push(bob, 'worker_advances', 'e1000000-0000-0000-0000-000000000001', v_adv) = 'accepted', 'advance');
  perform test_assert(hm_push(bob, 'party_entries', 'b1000000-0000-0000-0000-000000000001', v_bill) = 'accepted', 'bill');
  perform test_assert(hm_push(bob, 'payment_requests', 'f1000000-0000-0000-0000-000000000001', v_req) = 'accepted', 'request');
  perform test_assert(hm_photo(bob, 'b1000000-0000-0000-0000-000000000001', 'aa000000-0000-0000-0000-000000000001') = 'accepted', 'photo');
  perform test_assert(hm_file(bob, 'b1000000-0000-0000-0000-000000000001', 'aa000000-0000-0000-0000-000000000001') = 'ok', 'file');

  perform test_assert(hm_reads(bob) = '1,1,1,1,1,1,1,1,1,1,1,1,1', 'bob reads money before: ' || hm_reads(bob));
  perform test_assert(hm_reads(dave) = '1,1,1,1,1,1,1,1,1,1,1,1,1', 'dave reads money before: ' || hm_reads(dave));

  perform test_assert(hm_try(alice, format('select public.set_hide_amounts(%L, %L, true)', v_org, bob)) = 'ok', 'hide bob');
  perform test_assert(hm_try(alice, format('select public.set_hide_amounts(%L, %L, true)', v_org, dave)) = 'ok', 'hide dave');

  -- nothing from any table or view; bob keeps only the photo he took
  perform test_assert(hm_reads(bob) = '0,0,0,0,0,0,0,0,0,0,0,1,1', 'hidden bob: ' || hm_reads(bob));
  perform test_assert(hm_reads(dave) = '0,0,0,0,0,0,0,0,0,0,0,0,0', 'hidden dave: ' || hm_reads(dave));
  perform test_assert(hm_reads(alice) = '1,1,1,1,1,1,1,1,1,1,1,1,1', 'the owner still reads: ' || hm_reads(alice));

  -- a phone that missed an answer sends again and hears "done"
  perform test_assert(hm_push(bob, 'cash_entries', 'c1000000-0000-0000-0000-000000000001', v_cash) = 'accepted', 'cash retry');
  perform test_assert(hm_push(bob, 'worker_advances', 'e1000000-0000-0000-0000-000000000001', v_adv) = 'accepted', 'advance retry');
  perform test_assert(hm_push(bob, 'party_entries', 'b1000000-0000-0000-0000-000000000001', v_bill) = 'accepted', 'bill retry');
  perform test_assert(hm_push(bob, 'payment_requests', 'f1000000-0000-0000-0000-000000000001', v_req) = 'accepted', 'request retry');
  perform test_assert(hm_photo(bob, 'b1000000-0000-0000-0000-000000000001', 'aa000000-0000-0000-0000-000000000001') = 'accepted', 'photo retry');
  perform test_assert(hm_push(bob, 'payment_requests', 'f1000000-0000-0000-0000-000000000001', v_req || '{"amount_paise": 1}') = 'conflict', 'changed request');

  -- and new records still save
  perform test_assert(hm_push(bob, 'cash_entries', 'c1000000-0000-0000-0000-000000000002', v_cash) = 'accepted', 'hidden cash');
  perform test_assert(hm_push(bob, 'worker_advances', 'e1000000-0000-0000-0000-000000000002', v_adv) = 'accepted', 'hidden advance');
  perform test_assert(hm_push(bob, 'party_entries', 'b1000000-0000-0000-0000-000000000002', v_bill) = 'accepted', 'hidden bill');
  perform test_assert(hm_push(bob, 'payment_requests', 'f1000000-0000-0000-0000-000000000002', v_req) = 'accepted', 'hidden request');
  perform test_assert(hm_photo(bob, 'b1000000-0000-0000-0000-000000000002', 'aa000000-0000-0000-0000-000000000002') = 'accepted', 'hidden photo');
  perform test_assert(hm_file(bob, 'b1000000-0000-0000-0000-000000000002', 'aa000000-0000-0000-0000-000000000002') = 'ok', 'hidden file');
  perform test_assert(hm_try(dave, format(
    'select public.apply_cash_entry(%L, %L, current_date - 1, ''food'', 100, null, null, ''office'')',
    'c1000000-0000-0000-0000-000000000003', v_site)) = 'ok', 'a hidden accountant records an office entry');

  -- someone else's records stay closed
  perform test_assert(hm_photo(dave, 'b1000000-0000-0000-0000-000000000001', 'aa000000-0000-0000-0000-000000000003') <> 'accepted',
    'a hidden user adds no photo to another person''s bill');
  perform test_as(dave);
  perform test_assert((select count(*) from public.my_payment_request('f1000000-0000-0000-0000-000000000001')) = 0,
    'my_payment_request gives only your own');
  perform test_assert((select count(*) from public.my_money_record('b1000000-0000-0000-0000-000000000001')) = 0,
    'my_money_record gives only your own');
  execute 'reset role';

  perform test_assert(hm_try(alice, format('select public.set_hide_amounts(%L, %L, false)', v_org, bob)) = 'ok', 'show bob');
  perform test_assert(split_part(hm_reads(bob), ',', 1) = '3', 'bob reads again: ' || hm_reads(bob));
end $$;

rollback;
