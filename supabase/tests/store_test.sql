-- Store (#479): issue, return, stock, below minimum, the module switch, roles and append-only.
-- Shim style, no pgTAP.
begin;

-- Org A: alice owner, carol PM (sites 1 and 3), bob supervisor (sites 1 and 3), dave accountant
-- (site 1), gina supervisor (no assignment). Org B: eve owner.
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@x'),
  ('b0000000-0000-0000-0000-00000000000b', 'bob@x'),
  ('c0000000-0000-0000-0000-00000000000c', 'carol@x'),
  ('d0000000-0000-0000-0000-00000000000d', 'dave@x'),
  ('e0000000-0000-0000-0000-00000000000e', 'eve@x'),
  ('90000000-0000-0000-0000-000000000009', 'gina@x');
insert into public.organizations (id, name, created_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Org A', 'a0000000-0000-0000-0000-00000000000a'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Org B', 'e0000000-0000-0000-0000-00000000000e');
insert into public.memberships (org_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', 'owner'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000c', 'project_manager'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'supervisor'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000d', 'accountant'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000009', 'supervisor'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-00000000000e', 'owner');
insert into public.sites (id, org_id, name, address, latitude, longitude, created_by) values
  ('51000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Site 1', 'x', 19.0, 73.0, 'a0000000-0000-0000-0000-00000000000a'),
  ('51000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'Site 2', 'x', 19.1, 73.1, 'a0000000-0000-0000-0000-00000000000a'),
  ('51000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'Site 3', 'x', 19.2, 73.2, 'a0000000-0000-0000-0000-00000000000a'),
  ('51000000-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-000000000002', 'Site B', 'x', 18.0, 72.0, 'e0000000-0000-0000-0000-00000000000e');
insert into public.site_assignments (org_id, site_id, user_id, assigned_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-00000000000a'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-00000000000a'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000d', 'a0000000-0000-0000-0000-00000000000a'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000c', 'a0000000-0000-0000-0000-00000000000a'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000003', 'c0000000-0000-0000-0000-00000000000c', 'a0000000-0000-0000-0000-00000000000a');
create function public.st_try(p_uid uuid, p_sql text) returns text language plpgsql as $$
begin
  perform test_as(p_uid);
  execute p_sql;
  execute 'reset role';
  return 'ok';
exception when others then
  execute 'reset role';
  return sqlstate || ': ' || sqlerrm;
end $$;

create function public.st_move(p_uid uuid, p_id int, p_kind text, p_qty int, p_issue int default null,
  p_condition text default null, p_holder text default null)
returns text language sql as $$
  select public.st_try(p_uid, format('select public.apply_store_movement(%L, %L, %L, %s, current_date, %L, null, null, %L, %L)',
    ('77000000-0000-0000-0000-' || lpad(p_id::text, 12, '0'))::uuid, '5e000000-0000-0000-0000-000000000001', p_kind, p_qty,
    p_holder, ('77000000-0000-0000-0000-' || lpad(p_issue::text, 12, '0'))::uuid, p_condition))
$$;

create function public.st_push(p_uid uuid, p_id int, p_payload jsonb) returns text language plpgsql as $$
declare v jsonb;
begin
  perform test_as(p_uid);
  v := public.sync_push(jsonb_build_object('version', 1, 'device_id', 'd1', 'records', jsonb_build_array(jsonb_build_object(
    'entity', 'store_movements', 'record_id', '77000000-0000-0000-0000-' || lpad(p_id::text, 12, '0'), 'payload', p_payload))));
  execute 'reset role';
  return concat_ws('/', v -> 'results' -> 0 ->> 'verdict', v -> 'results' -> 0 ->> 'reason');
end $$;

do $$
declare
  alice uuid := 'a0000000-0000-0000-0000-00000000000a';
  bob   uuid := 'b0000000-0000-0000-0000-00000000000b';
  carol uuid := 'c0000000-0000-0000-0000-00000000000c';
  dave  uuid := 'd0000000-0000-0000-0000-00000000000d';
  eve   uuid := 'e0000000-0000-0000-0000-00000000000e';
  gina  uuid := '90000000-0000-0000-0000-000000000009';
  add_item text := 'insert into public.store_items (org_id, site_id, name, min_quantity) values '
    || '(''aaaaaaaa-0000-0000-0000-000000000001'', ''51000000-0000-0000-0000-000000000001'', %L, 3)';
  issue jsonb;
  r text;
begin
  -- Off: nothing is written.
  r := st_try(alice, format(add_item, 'Drill'));
  perform test_assert(r like '42501%', 'no item while the store is off: ' || r);
  r := st_try(alice, 'select public.set_module_enabled(''aaaaaaaa-0000-0000-0000-000000000001'', ''store'', true)');
  perform test_assert(r = 'ok', 'the owner switches the store on: ' || r);

  -- Setting up is the owner's or an assigned project manager's.
  r := st_try(bob, format(add_item, 'Drill'));
  perform test_assert(r like '42501%', 'a supervisor cannot add an item: ' || r);
  r := st_try(dave, format(add_item, 'Drill'));
  perform test_assert(r like '42501%', 'an accountant cannot add an item: ' || r);
  r := st_try(eve, format(add_item, 'Drill'));
  perform test_assert(r like '42501%', 'another organisation cannot add an item: ' || r);
  r := st_try(carol, format(add_item, 'Drill'));
  perform test_assert(r = 'ok', 'a project manager adds an item: ' || r);
  update public.store_items set id = '5e000000-0000-0000-0000-000000000001' where name = 'Drill';

  r := st_move(bob, 1, 'add', 5);
  perform test_assert(r like '42501%', 'a supervisor cannot add stock: ' || r);
  r := st_move(carol, 1, 'add', 5);
  perform test_assert(r = 'ok', 'a project manager adds stock: ' || r);

  -- Issue and return are the site recorder's.
  r := st_move(dave, 2, 'issue', 3, null, null, 'Ramesh');
  perform test_assert(r like '42501%', 'an accountant cannot issue: ' || r);
  r := st_move(gina, 2, 'issue', 3, null, null, 'Ramesh');
  perform test_assert(r like '42501%', 'an unassigned supervisor cannot issue: ' || r);
  issue := jsonb_build_object('site_id', '51000000-0000-0000-0000-000000000001',
    'item_id', '5e000000-0000-0000-0000-000000000001', 'kind', 'issue', 'quantity', 3,
    'occurred_on', current_date, 'holder_name', 'Ramesh');
  r := st_push(bob, 2, issue);
  perform test_assert(r = 'accepted', 'the phone issues: ' || r);
  perform test_assert((select in_stock = 2 and out_quantity = 3 and low from public.store_stock), 'issued stock is out and below minimum');

  r := st_move(bob, 3, 'return', 4, 2, 'good');
  perform test_assert(r like '22023%', 'no more than is out comes back: ' || r);
  r := st_move(bob, 3, 'return', 1, 9, 'good');
  perform test_assert(r like '23503%', 'a return waits for its issue: ' || r);
  r := st_move(bob, 3, 'return', 1, 2, 'damaged');
  perform test_assert(r = 'ok', 'a damaged item comes back: ' || r);
  r := st_move(bob, 4, 'return', 1, 2, 'lost');
  perform test_assert(r = 'ok', 'a lost item is closed off: ' || r);
  perform test_assert((select in_stock = 3 and out_quantity = 1 and not low from public.store_stock), 'lost does not restock');
  perform test_assert((select out_quantity = 1 and holder_name = 'Ramesh' from public.store_out), 'what is out, with whom');

  -- Append-only, and no client writes movements directly.
  perform test_assert(
    not has_table_privilege('authenticated', 'public.store_movements', 'INSERT')
    and not has_table_privilege('authenticated', 'public.store_movements', 'UPDATE')
    and not has_table_privilege('authenticated', 'public.store_movements', 'DELETE'),
    'no client writes movements directly');
  begin
    update public.store_movements set quantity = 1;
    raise exception 'update was allowed';
  exception when insufficient_privilege then null;
  end;

  -- Off again: new records are refused, an accepted one is still accepted, and reads still work.
  r := st_try(alice, 'select public.set_module_enabled(''aaaaaaaa-0000-0000-0000-000000000001'', ''store'', false)');
  r := st_push(bob, 5, issue);
  perform test_assert(r = 'rejected/module_off', 'a new record is refused while off: ' || r);
  r := st_push(bob, 2, issue);
  perform test_assert(r = 'accepted', 'a retry of an accepted record still succeeds: ' || r);
  r := st_move(carol, 6, 'add', 1);
  perform test_assert(r like 'PS411%', 'no stock is added while off: ' || r);
  perform test_as(bob);
  perform test_assert((select count(*) from public.store_stock) = 1, 'reads do not ask the switch');
  execute 'reset role';
end $$;

rollback;
