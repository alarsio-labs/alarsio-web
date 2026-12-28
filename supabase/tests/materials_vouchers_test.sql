-- Materials sub-items and debit vouchers (#477): the hierarchy, the stock a voucher moves, the
-- below-minimum alert after it, roles, replay, cancellation and append-only. Shim style, no pgTAP.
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
insert into public.materials (id, org_id, site_id, name, unit, low_stock_threshold, created_by) values
  ('a1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'Cement', 'bag', 20, 'a0000000-0000-0000-0000-00000000000a'),
  ('a1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000002', 'Cement', 'bag', null, 'a0000000-0000-0000-0000-00000000000a'),
  ('a1000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000003', 'Cement', 'bag', null, 'a0000000-0000-0000-0000-00000000000a'),
  ('a1000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000003', 'Sand', 'cft', null, 'a0000000-0000-0000-0000-00000000000a');
insert into public.parties (id, org_id, name, created_by) values
  ('9a000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Gupta Traders', 'a0000000-0000-0000-0000-00000000000a');
insert into public.material_transactions (org_id, site_id, material_id, kind, quantity, occurred_on, recorded_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'opening', 50, current_date, 'a0000000-0000-0000-0000-00000000000a');

create function public.mv_try(p_uid uuid, p_sql text) returns text language plpgsql as $$
begin
  perform test_as(p_uid);
  execute p_sql;
  execute 'reset role';
  return 'ok';
exception when others then
  execute 'reset role';
  return sqlstate || ': ' || sqlerrm;
end $$;

create function public.mv_send(p_uid uuid, p_id uuid, p_qty numeric, p_to uuid default null, p_party uuid default null)
returns text language sql as $$
  select public.mv_try(p_uid, format(
    'select public.apply_material_voucher(%L, %L, %s, current_date, %L, %L)',
    p_id, 'a1000000-0000-0000-0000-000000000001', p_qty, p_to, p_party))
$$;

create function public.mv_balance(p_n int) returns numeric language sql as $$
  select balance from public.material_balances where material_id = ('a1000000-0000-0000-0000-00000000000' || p_n)::uuid
$$;

do $$
declare
  alice uuid := 'a0000000-0000-0000-0000-00000000000a';
  bob   uuid := 'b0000000-0000-0000-0000-00000000000b';
  carol uuid := 'c0000000-0000-0000-0000-00000000000c';
  dave  uuid := 'd0000000-0000-0000-0000-00000000000d';
  eve   uuid := 'e0000000-0000-0000-0000-00000000000e';
  c2    uuid := 'a1000000-0000-0000-0000-000000000002';
  c3    uuid := 'a1000000-0000-0000-0000-000000000003';
  sand  uuid := 'a1000000-0000-0000-0000-000000000004';
  party uuid := '9a000000-0000-0000-0000-000000000001';
  v1    uuid := '77000000-0000-0000-0000-000000000001';
  v2    uuid := '77000000-0000-0000-0000-000000000002';
  r text;
begin
  -- Roles: owner, or project manager on both sites. Nobody else.
  r := mv_send(bob, v1, 5, c3);
  perform test_assert(r like '42501%', 'a supervisor cannot send material: ' || r);
  r := mv_send(dave, v1, 5, c3);
  perform test_assert(r like '42501%', 'an accountant cannot send material: ' || r);
  r := mv_send(eve, v1, 5, c3);
  perform test_assert(r like '42501%', 'another organisation cannot send material: ' || r);
  r := mv_send(carol, v1, 5, c2);
  perform test_assert(r like '42501%', 'a project manager cannot send to a site they are not on: ' || r);
  r := mv_send(alice, v1, 5, sand);
  perform test_assert(r like '22023%', 'a transfer needs the same unit: ' || r);
  r := mv_send(alice, v1, 5, c3, party);
  perform test_assert(r like '22023%', 'a voucher has one destination: ' || r);

  -- A transfer moves stock between sites; the sender drops to its minimum of 20 and alerts.
  r := mv_send(carol, v1, 30, c3);
  perform test_assert(r = 'ok', 'a project manager sends between their sites: ' || r);
  perform test_assert(mv_balance(1) = 20 and mv_balance(3) = 30, 'the transfer is in both balances');
  perform test_assert(exists (select 1 from public.material_alerts
    where material_id = 'a1000000-0000-0000-0000-000000000001' and alert = 'low'), 'at the minimum alerts');
  r := mv_send(carol, v1, 30, c3);
  perform test_assert(r = 'ok' and mv_balance(1) = 20, 'a replay changes nothing: ' || r);
  r := mv_send(carol, v1, 31, c3);
  perform test_assert(r like '23505%', 'the same id with other content conflicts: ' || r);

  -- A return leaves the site and reaches no other.
  r := mv_send(alice, v2, 5, null, party);
  perform test_assert(r = 'ok' and mv_balance(1) = 15 and mv_balance(3) = 30, 'a return reduces one balance: ' || r);
  perform test_assert((select array_agg(voucher_no order by voucher_no) from public.material_vouchers) = array[1, 2],
    'vouchers are numbered per organisation');

  -- Cancelling is a new row, once.
  r := mv_try(bob, format('select public.cancel_material_voucher(%L, %L)', '77000000-0000-0000-0000-000000000003', v1));
  perform test_assert(r like '42501%', 'a supervisor cannot cancel: ' || r);
  r := mv_try(alice, format('select public.cancel_material_voucher(%L, %L)', '77000000-0000-0000-0000-000000000003', v1));
  perform test_assert(r = 'ok' and mv_balance(1) = 45 and mv_balance(3) = 0, 'cancelling returns the stock: ' || r);
  r := mv_try(alice, format('select public.cancel_material_voucher(%L, %L)', '77000000-0000-0000-0000-000000000004', v1));
  perform test_assert(r like '23505%', 'a voucher is cancelled once: ' || r);
  perform test_assert((select count(*) from public.material_vouchers) = 3, 'a cancellation adds a row');

  -- Append-only and no direct writes.
  perform test_assert(
    not has_table_privilege('authenticated', 'public.material_vouchers', 'INSERT')
    and not has_table_privilege('authenticated', 'public.material_vouchers', 'UPDATE')
    and not has_table_privilege('authenticated', 'public.material_vouchers', 'DELETE'),
    'no client writes vouchers directly');
  begin
    update public.material_vouchers set quantity = 1 where id = v2;
    raise exception 'update was allowed';
  exception when insufficient_privilege then null;
  end;

  -- Sub-items: one level, same site.
  r := mv_try(alice, format('insert into public.materials (org_id, site_id, name, unit, parent_id) values (%L, %L, %L, %L, %L)',
    'aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'Cement 53', 'bag',
    'a1000000-0000-0000-0000-000000000001'));
  perform test_assert(r = 'ok', 'the owner adds a sub-item: ' || r);
  r := mv_try(alice, format('insert into public.materials (org_id, site_id, name, unit, parent_id) select org_id, site_id, %L, unit, id from public.materials where name = %L',
    'Deeper', 'Cement 53'));
  perform test_assert(r like '22023%', 'a sub-item has no sub-items: ' || r);
  r := mv_try(alice, format('insert into public.materials (org_id, site_id, name, unit, parent_id) values (%L, %L, %L, %L, %L)',
    'aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000003', 'Wrong', 'bag',
    'a1000000-0000-0000-0000-000000000001'));
  perform test_assert(r like '23503%', 'the parent is on the same site: ' || r);
end $$;

rollback;
