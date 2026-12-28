-- Other expenses (#475, ADR-092): the switch, the balance, Office entries, a cancellation, a bill
-- photo and a user whose amounts are hidden.
begin;

-- Org A: owner a01, supervisor a03. Org B: owner b01.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000a01', 'owner-a@test.local'),
  ('00000000-0000-0000-0000-000000000a03', 'sup-a@test.local'),
  ('00000000-0000-0000-0000-000000000b01', 'owner-b@test.local');
insert into public.organizations (id, name, created_by) values
  ('10000000-0000-0000-0000-00000000000a', 'Org A', '00000000-0000-0000-0000-000000000a01'),
  ('10000000-0000-0000-0000-00000000000b', 'Org B', '00000000-0000-0000-0000-000000000b01');
insert into public.memberships (org_id, user_id, role) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000a01', 'owner'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000a03', 'supervisor'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000b01', 'owner');
insert into public.sites (id, org_id, name, address, latitude, longitude, created_by) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-00000000000a', 'A One', 'Pune', 19, 73, '00000000-0000-0000-0000-000000000a01');
insert into public.site_assignments (org_id, site_id, user_id, assigned_by) values
  ('10000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000a03', '00000000-0000-0000-0000-000000000a01');

-- Run one statement as a user: 'ok' or the SQLSTATE.
create function public.oe_try(p_user uuid, p_sql text) returns text language plpgsql as $$
declare s text := 'ok';
begin
  perform test_as(p_user);
  begin execute p_sql; exception when others then s := sqlstate; end;
  execute 'reset role';
  return s;
end $$;

-- The supervisor's phone sends one record; the answer is "verdict/reason".
create function public.oe_push(p_entity text, p_record uuid, p_payload jsonb) returns text language plpgsql as $$
declare v jsonb;
begin
  perform test_as('00000000-0000-0000-0000-000000000a03');
  v := public.sync_push(jsonb_build_object('version', 1, 'device_id', 'd1', 'records', jsonb_build_array(
    jsonb_build_object('entity', p_entity, 'record_id', p_record, 'payload', p_payload))));
  execute 'reset role';
  return concat_ws('/', v -> 'results' -> 0 ->> 'verdict', v -> 'results' -> 0 ->> 'reason');
end $$;

create function public.oe_expense(p_head text, p_amount bigint, p_quantity numeric default null, p_rate bigint default null)
returns jsonb language sql as $$
  select jsonb_build_object('site_id', '20000000-0000-0000-0000-0000000000a1', 'entry_date', current_date,
    'category', 'other', 'amount_paise', p_amount, 'note', null, 'reverses_id', null,
    'head', p_head, 'quantity', p_quantity, 'rate_paise', p_rate);
$$;

create function public.oe_box() returns bigint language sql as $$
  select coalesce(sum(case when (reverses_id is null) = (category = 'received') then amount_paise else -amount_paise end), 0)::bigint
    from public.cash_entries where source = 'site';
$$;

do $$
declare
  v_owner   constant uuid := '00000000-0000-0000-0000-000000000a01';
  v_sup     constant uuid := '00000000-0000-0000-0000-000000000a03';
  v_owner_b constant uuid := '00000000-0000-0000-0000-000000000b01';
  v_org     constant uuid := '10000000-0000-0000-0000-00000000000a';
  v_site    constant uuid := '20000000-0000-0000-0000-0000000000a1';
  v_first   constant uuid := 'e1000000-0000-0000-0000-000000000001';
  v_second  constant uuid := 'e1000000-0000-0000-0000-000000000002';
  v_hidden  constant uuid := 'e1000000-0000-0000-0000-000000000003';
  v_photo   constant uuid := 'f1000000-0000-0000-0000-000000000001';
  v_add     constant text := 'select public.add_expense_head(''10000000-0000-0000-0000-00000000000a'', %L)';
  v_reverse constant text := 'select public.apply_cash_entry(%L, %L, current_date, ''other'', 6000, null, %L)';
  n bigint;
  v text;
begin
  -- 1. off: refused, and nothing written
  v := oe_push('cash_entries', v_first, oe_expense('water', 6000, 3, 2000));
  perform test_assert(v = 'rejected/module_off', '[1.01] refused while off: ' || v);
  perform test_assert(oe_try(v_owner, format(v_add, 'Diesel can')) = 'PS411', '[1.02] no custom head while off');
  perform test_assert(oe_box() = 0, '[1.03] nothing was written');

  -- 2. on: the expense is saved and leaves the box
  perform test_assert(oe_try(v_owner, format('select public.set_module_enabled(%L, %L, true)', v_org, 'other_expenses')) = 'ok', '[2.01] switch on');
  v := oe_push('cash_entries', v_first, oe_expense('water', 6000, 3, 2000));
  perform test_assert(v = 'accepted', '[2.02] accepted: ' || v);
  perform test_assert(oe_push('cash_entries', v_first, oe_expense('water', 6000, 3, 2000)) = 'accepted', '[2.03] a retry is accepted');
  perform test_assert(oe_box() = -6000, '[2.04] the box goes down once');
  perform test_assert(exists (select 1 from public.cash_book_heads where head = 'water' and paise = 6000), '[2.05] spend by head');
  perform test_assert(oe_push('cash_entries', v_second, oe_expense('water', 7000, 3, 2000)) like 'rejected%', '[2.06] amount must be quantity times rate');
  perform test_assert(oe_push('cash_entries', v_second, oe_expense('Diesel can', 500)) like 'rejected%', '[2.07] an unknown head is refused');

  -- 3. custom heads
  perform test_assert(oe_try(v_sup, format(v_add, 'Diesel can')) = '42501', '[3.01] only the owner adds a head');
  perform test_assert(oe_try(v_owner_b, format(v_add, 'Diesel can')) = '42501', '[3.02] not another owner');
  perform test_assert(oe_try(v_owner, format(v_add, 'water')) = '23514', '[3.03] a default name is taken');
  perform test_assert(oe_try(v_owner, format(v_add, 'Diesel can')) = 'ok', '[3.04] the owner adds one');
  perform test_assert(oe_try(v_owner, format(v_add, 'diesel CAN')) = '23505', '[3.05] once per name');
  perform test_assert(oe_push('cash_entries', v_second, oe_expense('Diesel can', 500)) = 'accepted', '[3.06] and it can be used');

  -- 4. Office: recorded by the office, the box does not move
  perform test_assert(oe_try(v_sup, format('select public.apply_cash_entry(gen_random_uuid(), %L, current_date, ''other'', 900, null, null, ''office'', ''tea'')', v_site)) = '42501',
    '[4.01] a supervisor records no office entry');
  n := oe_box();
  perform test_assert(oe_try(v_owner, format('select public.apply_cash_entry(gen_random_uuid(), %L, current_date, ''other'', 900, null, null, ''office'', ''tea'')', v_site)) = 'ok',
    '[4.02] the owner does');
  perform test_assert(oe_box() = n, '[4.03] the box is unchanged');
  perform test_assert(exists (select 1 from public.cash_book_heads where head = 'tea' and source = 'office' and paise = 900), '[4.04] it is on the statement side');

  -- 5. a bill photo
  v := oe_push('money_photos', v_photo, jsonb_build_object('cash_entry_id', v_first, 'bill_id', null, 'request_id', null,
    'storage_path', format('%s/%s/%s/%s.jpg', v_org, v_site, v_first, v_photo), 'size_bytes', 100, 'content_type', 'image/jpeg'));
  perform test_assert(v = 'accepted', '[5.01] the photo is filed under the expense: ' || v);

  -- 6. cancel, even after the switch is off; the head goes with it
  perform test_assert(oe_try(v_owner, format('select public.set_module_enabled(%L, %L, false)', v_org, 'other_expenses')) = 'ok', '[6.01] off');
  n := oe_box();
  perform test_assert(oe_try(v_sup, format(v_reverse, gen_random_uuid(), v_site, v_first)) = 'ok', '[6.02] a cancellation is allowed while off');
  perform test_assert(oe_box() = n + 6000, '[6.03] the money is back in the box');
  perform test_assert(exists (select 1 from public.cash_entries where reverses_id = v_first and head = 'water' and quantity = 3 and rate_paise = 2000),
    '[6.04] the reversal carries the head');
  perform test_assert(exists (select 1 from public.cash_book_heads where head = 'water' and paise = 0), '[6.05] spend nets to zero');

  -- 7. hidden amounts: can record and add a photo, reads no amount
  perform test_assert(oe_try(v_owner, format('select public.set_module_enabled(%L, %L, true)', v_org, 'other_expenses')) = 'ok', '[7.01] on');
  perform test_assert(oe_try(v_owner, format('select public.set_hide_amounts(%L, %L, true)', v_org, v_sup)) = 'ok', '[7.02] hide amounts');
  v := oe_push('cash_entries', v_hidden, oe_expense('ration', 1200));
  perform test_assert(v = 'accepted', '[7.03] still records: ' || v);
  v := oe_push('money_photos', 'f1000000-0000-0000-0000-000000000002', jsonb_build_object('cash_entry_id', v_hidden,
    'storage_path', format('%s/%s/%s/%s.jpg', v_org, v_site, v_hidden, 'f1000000-0000-0000-0000-000000000002'), 'size_bytes', 100, 'content_type', 'image/jpeg'));
  perform test_assert(v = 'accepted', '[7.04] still adds a photo: ' || v);
  perform test_as(v_sup);
  select count(*) into n from public.cash_entries;
  execute 'reset role';
  perform test_assert(n = 0, '[7.05] and reads no amount');

  -- 8. heads stay in their organisation
  perform test_as(v_owner_b);
  select count(*) into n from public.expense_heads;
  execute 'reset role';
  perform test_assert(n = 0, '[8.01] another organisation reads no head');
end $$;

rollback;
