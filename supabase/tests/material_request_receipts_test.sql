-- Material requests (#476): needed by, mark sent, the receipt link, the photo, the switch, roles.
begin;

-- Org A: owner a01, project manager a02, supervisor a03, accountant a05. Org B: owner b01.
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
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000b01', 'owner');
insert into public.sites (id, org_id, name, address, latitude, longitude, created_by) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-00000000000a', 'A One', 'Pune', 19, 73, '00000000-0000-0000-0000-000000000a01');
insert into public.site_assignments (org_id, site_id, user_id, assigned_by) values
  ('10000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000a03', '00000000-0000-0000-0000-000000000a01'),
  ('10000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000a02', '00000000-0000-0000-0000-000000000a01');
insert into public.materials (id, org_id, site_id, name, unit, created_by) values
  ('30000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-0000000000a1', 'Cement', 'bag', '00000000-0000-0000-0000-000000000a01');

-- What one call answers as the given user: 'ok', or the SQLSTATE it raised.
create function mr_try(p_user uuid, p_sql text) returns text language plpgsql as $$
declare v_out text := 'ok';
begin
  perform test_as(p_user);
  begin execute p_sql; exception when others then v_out := sqlstate; end;
  execute 'reset role';
  return v_out;
end $$;

create function mr_push(p_user uuid, p_entity text, p_id uuid, p_payload jsonb) returns text language plpgsql as $$
declare v jsonb;
begin
  perform test_as(p_user);
  v := public.sync_push(jsonb_build_object('version', 1, 'device_id', 't', 'records', jsonb_build_array(
    jsonb_build_object('entity', p_entity, 'record_id', p_id, 'payload', p_payload)))) -> 'results' -> 0;
  execute 'reset role';
  return (v ->> 'verdict') || coalesce('/' || (v ->> 'reason'), '');
end $$;

do $$
declare
  v_owner uuid := '00000000-0000-0000-0000-000000000a01';
  v_pm    uuid := '00000000-0000-0000-0000-000000000a02';
  v_sup   uuid := '00000000-0000-0000-0000-000000000a03';
  v_acct  uuid := '00000000-0000-0000-0000-000000000a05';
  v_req   uuid := '40000000-0000-0000-0000-000000000001';
  v_req_2 uuid := '40000000-0000-0000-0000-000000000002';
  v_txn   uuid := '50000000-0000-0000-0000-000000000001';
  v_link  uuid := '60000000-0000-0000-0000-000000000001';
  v_photo uuid := '70000000-0000-0000-0000-000000000001';
  v_ask   jsonb := '{"material_id":"30000000-0000-0000-0000-0000000000c1","quantity":10,"note":null,"needed_by":"2026-12-31"}';
  v_to    jsonb;
  v_pic   jsonb;
  v_sql   text;
  n       int;
begin
  perform test_assert(mr_try(v_owner, $q$select public.set_module_enabled('10000000-0000-0000-0000-00000000000a', 'material_requests', true)$q$) = 'ok', '[0.01] on');

  -- 1. ask, with a needed-by date and a photo
  perform test_assert(mr_push(v_sup, 'material_requests', v_req, v_ask) = 'accepted', '[1.01] ask');
  perform test_assert(mr_push(v_sup, 'material_requests', v_req, v_ask) = 'accepted', '[1.02] a retry succeeds');
  perform test_assert(mr_push(v_sup, 'material_requests', v_req_2, v_ask || '{"needed_by":"today"}') = 'rejected/invalid_input', '[1.03] a date, not a word');
  perform test_assert(mr_push(v_sup, 'material_requests', v_req_2, v_ask) = 'accepted', '[1.04] a second ask');
  v_pic := jsonb_build_object('request_id', v_req, 'size_bytes', 100, 'content_type', 'image/jpeg', 'storage_path',
    '10000000-0000-0000-0000-00000000000a/20000000-0000-0000-0000-0000000000a1/' || v_req || '/' || v_photo || '.jpg');
  perform test_assert(mr_push(v_sup, 'material_request_photos', v_photo, v_pic) = 'accepted', '[1.05] one photo');
  perform test_assert(mr_push(v_sup, 'material_request_photos', v_photo, v_pic) = 'accepted', '[1.06] a retry succeeds');

  -- 2. the receipt, before and after the decision
  perform test_assert(mr_try(v_sup, format($q$select public.apply_material_transaction(%L, '30000000-0000-0000-0000-0000000000c1', 'receipt', 10, current_date)$q$, v_txn)) = 'ok', '[2.01] received');
  v_to := jsonb_build_object('request_id', v_req, 'transaction_id', v_txn);
  perform test_assert(mr_push(v_sup, 'material_request_receipts', v_link, v_to) = 'rejected/invalid_state', '[2.02] not before approval');

  v_sql := format($q$select public.review_material_request(%L, 'approved')$q$, v_req);
  foreach n in array array[1, 2] loop
    perform test_assert(mr_try(case n when 1 then v_sup else v_acct end, v_sql) = '42501', '[2.03] only owner or PM decides');
  end loop;
  perform test_assert(mr_try(v_pm, v_sql) = 'ok', '[2.04] approve');
  perform test_assert(mr_try(v_owner, format($q$select public.review_material_request(%L, 'sent')$q$, v_req)) = 'ok', '[2.05] then sent');
  perform test_assert(mr_try(v_owner, format($q$select public.review_material_request(%L, 'rejected', 'no')$q$, v_req)) = '55000', '[2.06] sent is not declined');
  perform test_assert(mr_try(v_owner, format($q$select public.review_material_request(%L, 'rejected', 'No money')$q$, v_req_2)) = 'ok', '[2.07] decline');
  perform test_assert(mr_push(v_sup, 'material_request_receipts', v_link, v_to || jsonb_build_object('request_id', v_req_2)) = 'rejected/invalid_state', '[2.08] a declined one takes no receipt');

  -- 3. the switch, then the link
  perform test_assert(mr_try(v_owner, $q$select public.set_module_enabled('10000000-0000-0000-0000-00000000000a', 'material_requests', false)$q$) = 'ok', '[3.01] off');
  perform test_assert(mr_push(v_sup, 'material_request_receipts', v_link, v_to) = 'rejected/module_off', '[3.02] off refuses the link');
  perform test_assert(mr_try(v_owner, $q$select public.set_module_enabled('10000000-0000-0000-0000-00000000000a', 'material_requests', true)$q$) = 'ok', '[3.03] on');
  perform test_assert(mr_push(v_sup, 'material_request_receipts', v_link, v_to) = 'accepted', '[3.04] linked');
  perform test_assert(mr_push(v_sup, 'material_request_receipts', v_link, v_to) = 'accepted', '[3.05] a retry succeeds');
  perform test_assert(mr_push(v_sup, 'material_request_receipts', gen_random_uuid(), v_to) = 'conflict/duplicate', '[3.06] a receipt links once');

  -- 4. another organisation sees nothing
  perform test_as('00000000-0000-0000-0000-000000000b01');
  select (select count(*) from public.material_request_receipts) + (select count(*) from public.material_request_photos) into n;
  execute 'reset role';
  perform test_assert(n = 0, '[4.01] isolated');
end $$;

rollback;
