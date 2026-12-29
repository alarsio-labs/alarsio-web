-- Vehicles and fuel (#480): vehicle days, the rented cost in the party ledger, fuel stock, mileage,
-- the module switch, roles, hidden amounts, the phone's push and append-only. Shim style, no pgTAP.
begin;

-- Org A: alice owner, carol PM (site 1), bob supervisor (site 1), dave accountant (site 1),
-- gina supervisor (no assignment). Org B: eve owner.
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
  ('51000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Site 1', 'x', 19.0, 73.0, 'a0000000-0000-0000-0000-00000000000a');
insert into public.site_assignments (org_id, site_id, user_id, assigned_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-00000000000a'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000d', 'a0000000-0000-0000-0000-00000000000a'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000c', 'a0000000-0000-0000-0000-00000000000a');

create function public.v_try(p_uid uuid, p_sql text) returns text language plpgsql as $$
begin
  perform test_as(p_uid);
  execute p_sql;
  execute 'reset role';
  return 'ok';
exception when others then
  execute 'reset role';
  return sqlstate || ': ' || sqlerrm;
end $$;

-- What one signed-in user reads.
create function public.v_read(p_uid uuid, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform test_as(p_uid);
  execute p_sql into v;
  execute 'reset role';
  return v;
end $$;

create function public.v_id(p_prefix text, p_n int) returns uuid language sql immutable as $$
  select (p_prefix || '000000-0000-0000-0000-' || lpad(p_n::text, 12, '0'))::uuid
$$;

-- A day of vehicle 1 (rented) or 2 (own), p_ago days back.
create function public.v_day(p_uid uuid, p_id int, p_vehicle int, p_ago int, p_meter numeric, p_reverses int default null)
returns text language sql as $$
  select public.v_try(p_uid, format('select public.apply_vehicle_day(%L, %L, current_date - %s, 1, %L, null, %L)',
    public.v_id('da', p_id), public.v_id('7e', p_vehicle), p_ago, p_meter, public.v_id('da', p_reverses)))
$$;

create function public.v_issue(p_uid uuid, p_id int, p_vehicle int, p_ago int, p_litres numeric, p_reverses int default null)
returns text language sql as $$
  select public.v_try(p_uid, format(
    'select public.apply_fuel_movement(%L, %L, ''issue'', current_date - %s, %s, %L, null, null, null, %L)',
    public.v_id('f1', p_id), '51000000-0000-0000-0000-000000000001', p_ago, p_litres,
    public.v_id('7e', p_vehicle), public.v_id('f1', p_reverses)))
$$;

create function public.v_push(p_uid uuid, p_entity text, p_id uuid, p_payload jsonb) returns text language plpgsql as $$
declare v jsonb;
begin
  perform test_as(p_uid);
  v := public.sync_push(jsonb_build_object('version', 1, 'device_id', 'd1', 'records', jsonb_build_array(jsonb_build_object(
    'entity', p_entity, 'record_id', p_id, 'payload', p_payload))));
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
  org   text := 'aaaaaaaa-0000-0000-0000-000000000001';
  site  text := '51000000-0000-0000-0000-000000000001';
  add_jcb text;
  stock text := 'select concat_ws(''/'', in_litres, out_litres, stock_litres) from public.fuel_stock';
  jcb text := 'select concat_ws(''/'', worked, cost_paise, litres, mileage) from public.vehicle_summary where name = ''JCB''';
  day jsonb;
  fuel jsonb;
  r text;
begin
  r := v_try(bob, format('select public.apply_party(%L, %L, ''Sharma'')', v_id('9a', 1), site));
  perform test_assert(r = 'ok', 'a party to rent from and buy fuel from: ' || r);
  add_jcb := format('select public.apply_vehicle(%L, %L, ''JCB'', ''MH12'', ''rented'', ''day'', ''hour'', %L, 500000)',
    v_id('7e', 1), site, v_id('9a', 1));

  -- Off: nothing is written.
  r := v_try(carol, add_jcb);
  perform test_assert(r like 'PS411%', 'no vehicle while off: ' || r);
  r := v_try(alice, format('select public.set_module_enabled(%L, ''vehicles'', true)', org));
  perform test_assert(r = 'ok', 'the owner switches the module on: ' || r);

  r := v_try(bob, add_jcb);
  perform test_assert(r like '42501%', 'a supervisor cannot add a vehicle: ' || r);
  r := v_try(eve, add_jcb);
  perform test_assert(r like '42501%', 'another organisation cannot add one: ' || r);
  r := v_try(carol, add_jcb);
  perform test_assert(r = 'ok', 'a project manager adds a rented vehicle: ' || r);
  r := v_try(carol, add_jcb);
  perform test_assert(r = 'ok', 'the same vehicle again is accepted: ' || r);
  r := v_try(carol, format('select public.apply_vehicle(%L, %L, ''Tipper'', null, ''own'', ''day'', ''km'')',
    v_id('7e', 2), site));
  perform test_assert(r = 'ok', 'an own vehicle has no owner or rate: ' || r);

  -- Vehicle days: the site's, from the phone.
  r := v_day(gina, 1, 1, 1, 100);
  perform test_assert(r like '42501%', 'an unassigned supervisor cannot mark a day: ' || r);
  day := jsonb_build_object('site_id', site, 'vehicle_id', v_id('7e', 1), 'work_date', current_date - 1,
    'quantity', 1, 'meter', 100, 'note', null);
  r := v_push(bob, 'vehicle_days', v_id('da', 1), day);
  perform test_assert(r = 'accepted', 'the phone marks a day: ' || r);
  r := v_push(bob, 'vehicle_days', v_id('da', 1), day);
  perform test_assert(r = 'accepted', 'a retry is accepted: ' || r);
  r := v_day(bob, 2, 1, 1, 101);
  perform test_assert(r like '23514%', 'a day is not billed twice: ' || r);
  r := v_day(bob, 2, 1, 0, 110);
  perform test_assert(r = 'ok', 'the next day is marked: ' || r);

  -- A rented day is owed to its owner; an own one costs nothing.
  r := v_read(alice, 'select concat_ws(''/'', count(*), sum(amount_paise)) from public.party_entries where kind = ''bill''');
  perform test_assert(r = '2/1000000', 'each rented day is a bill of the owner: ' || r);
  r := v_day(bob, 3, 2, 2, 1000);
  perform test_assert(r = 'ok', 'an own vehicle day: ' || r);
  r := v_day(bob, 4, 2, 0, 1100);
  perform test_assert(r = 'ok', 'and another: ' || r);
  perform test_assert((select count(*) = 2 from public.party_entries), 'an own vehicle is no bill');

  -- Fuel: bought from a party (a bill), issued to a vehicle.
  fuel := jsonb_build_object('site_id', site, 'kind', 'purchase', 'entry_date', current_date - 1, 'litres', 100,
    'vehicle_id', null, 'party_id', v_id('9a', 1), 'amount_paise', 950000, 'note', null);
  r := v_push(bob, 'fuel_movements', v_id('f1', 1), fuel);
  perform test_assert(r = 'accepted', 'the phone records a purchase: ' || r);
  r := v_push(bob, 'fuel_movements', v_id('f1', 1), fuel);
  perform test_assert(r = 'accepted', 'a retried purchase is accepted: ' || r);
  perform test_assert((select amount_paise = 950000 from public.party_entries where id = v_id('f1', 1)),
    'the purchase is the supplier''s bill');
  r := v_issue(bob, 2, 2, 1, 20);
  perform test_assert(r = 'ok', 'fuel to the tipper: ' || r);
  r := v_issue(bob, 3, 1, 0, 40);
  perform test_assert(r = 'ok', 'fuel to the JCB: ' || r);
  r := v_read(bob, stock);
  perform test_assert(r = '100.00/60.00/40.00', 'stock is bought less issued: ' || r);

  r := v_issue(bob, 4, 1, 0, 50);
  perform test_assert(r = 'ok', 'issuing above stock is accepted: ' || r);
  r := v_read(bob, stock);
  perform test_assert(r = '100.00/110.00/-10.00', 'and shows: ' || r);
  r := v_issue(bob, 5, 1, 0, 50, 4);
  perform test_assert(r = 'ok', 'the recorder cancels an issue: ' || r);

  -- Mileage: km per litre for the tipper, litres per hour for the machine.
  r := v_read(alice, 'select mileage from public.vehicle_summary where name = ''Tipper''');
  perform test_assert(r = '5.00', '100 km on 20 litres: ' || r);
  r := v_read(alice, jcb);
  perform test_assert(r = '2.00/1000000/40.00/4.00', 'days, cost, litres and litres per hour: ' || r);

  -- Cancel a rented day: its bill goes too.
  r := v_day(carol, 5, 1, 0, 110, 2);
  perform test_assert(r like '42501%', 'a project manager cannot take back a debt: ' || r);
  r := v_day(bob, 5, 1, 0, 110, 2);
  perform test_assert(r = 'ok', 'the recorder cancels the day: ' || r);
  r := v_read(alice, 'select concat_ws(''/'', worked, cost_paise) from public.vehicle_summary where name = ''JCB''');
  perform test_assert(r = '1.00/500000', 'a cancelled day leaves the cost: ' || r);
  perform test_assert((select count(*) = 1 from public.party_entries where reverses_id = v_id('da', 2)),
    'the bill is reversed');

  -- Cancel a purchase.
  r := v_try(dave, format(
    'select public.apply_fuel_movement(%L, %L, ''purchase'', current_date - 1, 100, null, %L, null, null, %L)',
    v_id('f1', 6), site, v_id('9a', 1), v_id('f1', 1)));
  perform test_assert(r = 'ok', 'the office cancels a purchase: ' || r);
  r := v_read(bob, stock);
  perform test_assert(r = '0.00/60.00/-60.00', 'its litres leave the stock: ' || r);
  perform test_assert((select count(*) = 1 from public.party_entries where reverses_id = v_id('f1', 1)),
    'and its bill is reversed');

  -- Hidden amounts: the vehicles stay readable, the money does not.
  r := v_read(carol, 'select rate_paise from public.vehicle_summary where name = ''JCB''');
  perform test_assert(r = '500000', 'a project manager sees the rate: ' || r);
  r := v_read(bob, 'select concat_ws(''/'', count(*), count(rate_paise), count(cost_paise)) from public.vehicle_summary');
  perform test_assert(r = '2/0/0', 'a supervisor sees no rate: ' || r);
  r := v_try(alice, format('select public.set_hide_amounts(%L, %L, true)', org, dave));
  perform test_assert(r = 'ok', 'the owner hides amounts from the accountant: ' || r);
  r := v_read(dave, 'select concat_ws(''/'', count(*), count(rate_paise), count(cost_paise)) from public.vehicle_summary');
  perform test_assert(r = '2/0/0', 'hidden amounts hide rate and cost, not the vehicle: ' || r);
  r := v_read(dave, 'select concat_ws(''/'', count(*) > 0, count(amount_paise)) from public.fuel_lines');
  perform test_assert(r = 't/0', 'and the fuel amounts, not the litres: ' || r);
  r := v_read(eve, 'select (select count(*) from public.vehicle_summary) + (select count(*) from public.fuel_lines)');
  perform test_assert(r = '0', 'another organisation reads nothing: ' || r);

  -- Append-only, and no client writes the ledger directly.
  perform test_assert(
    not has_table_privilege('authenticated', 'public.vehicles', 'INSERT')
    and not has_table_privilege('authenticated', 'public.vehicle_days', 'INSERT')
    and not has_table_privilege('authenticated', 'public.vehicle_days', 'UPDATE')
    and not has_table_privilege('authenticated', 'public.fuel_movements', 'INSERT'),
    'no client writes the ledger directly');
  begin
    update public.fuel_movements set litres = 1;
    raise exception 'update was allowed';
  exception when insufficient_privilege then null;
  end;

  -- Off again: new records are refused, an accepted one is still accepted, and reads still work.
  r := v_try(alice, format('select public.set_module_enabled(%L, ''vehicles'', false)', org));
  r := v_push(bob, 'vehicle_days', v_id('da', 9), day || jsonb_build_object('work_date', current_date - 3));
  perform test_assert(r = 'rejected/module_off', 'a new day is refused while off: ' || r);
  r := v_push(bob, 'vehicle_days', v_id('da', 1), day);
  perform test_assert(r = 'accepted', 'a retry of an accepted day still succeeds: ' || r);
  r := v_issue(bob, 9, 1, 0, 1);
  perform test_assert(r like 'PS411%', 'no fuel while off: ' || r);
  r := v_read(bob, 'select count(*) from public.vehicle_summary');
  perform test_assert(r = '2', 'reads do not ask the switch: ' || r);
end $$;

rollback;
