-- Subcontractors (#478): ledger balance, work above the order, cancellations, the module switch,
-- roles, hidden amounts, the phone's push and append-only. Shim style, no pgTAP.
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

create function public.sc_try(p_uid uuid, p_sql text) returns text language plpgsql as $$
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
create function public.sc_read(p_uid uuid, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform test_as(p_uid);
  execute p_sql into v;
  execute 'reset role';
  return v;
end $$;

create function public.sc_id(p_prefix text, p_n int) returns uuid language sql immutable as $$
  select (p_prefix || '000000-0000-0000-0000-' || lpad(p_n::text, 12, '0'))::uuid
$$;

create function public.sc_work(p_uid uuid, p_id int, p_qty numeric, p_reverses int default null)
returns text language sql as $$
  select public.sc_try(p_uid, format('select public.apply_work_entry(%L, %L, current_date, %s, null, %L)',
    public.sc_id('e1', p_id), public.sc_id('0d', 1), p_qty, public.sc_id('e1', p_reverses)))
$$;

create function public.sc_push(p_uid uuid, p_entity text, p_id uuid, p_payload jsonb) returns text language plpgsql as $$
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
  add_sub text := 'insert into public.subcontractors (org_id, name, work_types) values '
    || '(''aaaaaaaa-0000-0000-0000-000000000001'', %L, ''plaster'')';
  add_order text;
  pay text;
  balance text := 'select concat_ws(''/'', billed_paise, paid_paise, balance_paise) from public.subcontractor_balances';
  work jsonb;
  photo jsonb;
  r text;
begin
  add_order := format('select public.apply_work_order(%L, %L, %L, ''Plaster'', 100, ''sqft'', 5000)',
    sc_id('0d', 1), site, sc_id('5c', 1));
  pay := format('select public.record_subcontractor_payment(%L, %L, %L, current_date, 100000)',
    sc_id('ca', 1), site, sc_id('5c', 1));

  -- Off: nothing is written.
  r := sc_try(alice, format(add_sub, 'Ravi'));
  perform test_assert(r like '42501%', 'no subcontractor while off: ' || r);
  r := sc_try(alice, format('select public.set_module_enabled(%L, ''subcontractors'', true)', org));
  perform test_assert(r = 'ok', 'the owner switches the module on: ' || r);

  r := sc_try(bob, format(add_sub, 'Ravi'));
  perform test_assert(r like '42501%', 'a supervisor cannot add a subcontractor: ' || r);
  r := sc_try(eve, format(add_sub, 'Ravi'));
  perform test_assert(r like '42501%', 'another organisation cannot add one: ' || r);
  r := sc_try(carol, format(add_sub, 'Ravi'));
  perform test_assert(r = 'ok', 'a project manager adds a subcontractor: ' || r);
  update public.subcontractors set id = sc_id('5c', 1) where name = 'Ravi';

  r := sc_try(bob, add_order);
  perform test_assert(r like '42501%', 'a supervisor cannot set up a work order: ' || r);
  r := sc_try(dave, add_order);
  perform test_assert(r like '42501%', 'an accountant cannot set up a work order: ' || r);
  r := sc_try(carol, add_order);
  perform test_assert(r = 'ok', 'a project manager sets up a work order: ' || r);
  r := sc_try(carol, add_order);
  perform test_assert(r = 'ok', 'the same order again is accepted: ' || r);

  -- Work: recorded by the site, refused to others.
  r := sc_work(gina, 1, 60);
  perform test_assert(r like '42501%', 'an unassigned supervisor cannot record work: ' || r);
  r := sc_work(dave, 1, 60);
  perform test_assert(r like '42501%', 'an accountant cannot record work: ' || r);
  work := jsonb_build_object('site_id', site, 'work_order_id', sc_id('0d', 1), 'entry_date', current_date, 'quantity', 60);
  r := sc_push(bob, 'work_entries', sc_id('e1', 1), work);
  perform test_assert(r = 'accepted', 'the phone records work: ' || r);

  -- Above the ordered quantity: accepted, and flagged.
  r := sc_work(bob, 2, 50);
  perform test_assert(r = 'ok', 'work above the order is accepted: ' || r);
  r := sc_read(bob, 'select concat_ws(''/'', done_quantity, over_quantity, rate_paise) from public.work_order_progress');
  perform test_assert(r = '110.000/t', 'over the order, and a supervisor sees no rate: ' || r);
  r := sc_read(alice, balance);
  perform test_assert(r = '550000/0/550000', 'billed is quantity times rate: ' || r);

  -- Cancel work: a reversal row, once.
  r := sc_work(bob, 3, 40, 2);
  perform test_assert(r like '23514%', 'a reversal repeats the quantity: ' || r);
  r := sc_work(bob, 3, 50, 2);
  perform test_assert(r = 'ok', 'the recorder cancels the entry: ' || r);
  r := sc_work(carol, 4, 50, 2);
  perform test_assert(r like '23505%', 'an entry is cancelled once: ' || r);
  r := sc_read(alice, balance);
  perform test_assert(r = '300000/0/300000', 'a cancelled entry leaves the bill: ' || r);

  -- Payments are the office's, and go through the cash book.
  r := sc_try(bob, pay);
  perform test_assert(r like '42501%', 'a supervisor cannot pay: ' || r);
  r := sc_try(carol, pay);
  perform test_assert(r like '42501%', 'a project manager cannot pay: ' || r);
  r := sc_try(dave, pay);
  perform test_assert(r = 'ok', 'an accountant pays: ' || r);
  r := sc_try(dave, pay);
  perform test_assert(r = 'ok', 'the same payment again is accepted: ' || r);
  perform test_assert((select category = 'other' and source = 'office' from public.cash_entries where id = sc_id('ca', 1)),
    'the payment is an office entry in the cash book');
  r := sc_read(dave, balance);
  perform test_assert(r = '300000/100000/200000', 'balance is billed less paid: ' || r);
  r := sc_read(carol, 'select count(*) from public.subcontractor_balances');
  perform test_assert(r = '0', 'a project manager sees no balance: ' || r);
  r := sc_read(carol, 'select rate_paise from public.work_order_progress');
  perform test_assert(r = '5000', 'a project manager sees the rate: ' || r);

  r := sc_try(dave, format(
    'select public.apply_cash_entry(%L, %L, current_date, ''other'', 100000, null, %L, ''office'')',
    sc_id('ca', 2), site, sc_id('ca', 1)));
  perform test_assert(r = 'ok', 'the office cancels the payment in the cash book: ' || r);
  r := sc_read(alice, balance);
  perform test_assert(r = '300000/0/300000', 'a cancelled payment leaves the balance: ' || r);

  -- Hidden amounts: the order stays readable, the money does not.
  r := sc_try(alice, format('select public.set_hide_amounts(%L, %L, true)', org, dave));
  perform test_assert(r = 'ok', 'the owner hides amounts from the accountant: ' || r);
  r := sc_read(dave, 'select concat_ws(''/'', count(*), count(rate_paise)) from public.work_order_progress');
  perform test_assert(r = '1/0', 'hidden amounts hide the rate, not the order: ' || r);
  r := sc_read(dave, 'select (select count(*) from public.subcontractor_balances) + (select count(*) from public.subcontractor_payment_lines)');
  perform test_assert(r = '0', 'hidden amounts hide payments and balances: ' || r);
  r := sc_try(dave, format('select public.record_subcontractor_payment(%L, %L, %L, current_date, 5)',
    sc_id('ca', 3), site, sc_id('5c', 1)));
  perform test_assert(r like '42501%', 'hidden amounts cannot pay: ' || r);
  r := sc_read(eve, 'select (select count(*) from public.subcontractors) + (select count(*) from public.work_order_progress)');
  perform test_assert(r = '0', 'another organisation reads nothing: ' || r);

  -- Photos follow their entry.
  photo := jsonb_build_object('entry_id', sc_id('e1', 1), 'size_bytes', 10, 'content_type', 'image/jpeg',
    'storage_path', org || '/' || site || '/' || sc_id('e1', 1) || '/' || sc_id('f0', 1) || '.jpg');
  r := sc_push(carol, 'work_entry_photos', sc_id('f0', 1), photo);
  perform test_assert(r = 'rejected/permission_denied', 'only the recorder adds a photo: ' || r);
  r := sc_push(bob, 'work_entry_photos', sc_id('f0', 1), photo);
  perform test_assert(r = 'accepted', 'the recorder adds a photo: ' || r);

  -- Append-only, and no client writes the ledger directly.
  perform test_assert(
    not has_table_privilege('authenticated', 'public.work_entries', 'INSERT')
    and not has_table_privilege('authenticated', 'public.work_entries', 'UPDATE')
    and not has_table_privilege('authenticated', 'public.work_orders', 'UPDATE')
    and not has_table_privilege('authenticated', 'public.subcontractor_payments', 'INSERT'),
    'no client writes the ledger directly');
  begin
    update public.work_entries set quantity = 1;
    raise exception 'update was allowed';
  exception when insufficient_privilege then null;
  end;

  -- Off again: new records are refused, an accepted one is still accepted, and reads still work.
  r := sc_try(alice, format('select public.set_module_enabled(%L, ''subcontractors'', false)', org));
  r := sc_push(bob, 'work_entries', sc_id('e1', 9), work);
  perform test_assert(r = 'rejected/module_off', 'new work is refused while off: ' || r);
  r := sc_push(bob, 'work_entries', sc_id('e1', 1), work);
  perform test_assert(r = 'accepted', 'a retry of accepted work still succeeds: ' || r);
  r := sc_try(alice, format('select public.record_subcontractor_payment(%L, %L, %L, current_date, 5)',
    sc_id('ca', 4), site, sc_id('5c', 1)));
  perform test_assert(r like 'PS411%', 'no payment while off: ' || r);
  r := sc_read(bob, 'select count(*) from public.work_order_progress');
  perform test_assert(r = '1', 'reads do not ask the switch: ' || r);
end $$;

rollback;
