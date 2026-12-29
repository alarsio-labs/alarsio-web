-- Company invoice (#482, ADR-094): totals and rounding, CGST + SGST or IGST, numbering per
-- organisation and financial year, credit notes, roles, hidden amounts, the module switch and the
-- lock on an issued invoice. Shim style, no pgTAP.
begin;

-- Org A: alice owner, dave accountant (site 1), frank accountant (no assignment), bob supervisor
-- and carol PM (site 1). Org B: eve owner.
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@x'),
  ('b0000000-0000-0000-0000-00000000000b', 'bob@x'),
  ('c0000000-0000-0000-0000-00000000000c', 'carol@x'),
  ('d0000000-0000-0000-0000-00000000000d', 'dave@x'),
  ('e0000000-0000-0000-0000-00000000000e', 'eve@x'),
  ('f0000000-0000-0000-0000-00000000000f', 'frank@x');
insert into public.organizations (id, name, created_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Org A', 'a0000000-0000-0000-0000-00000000000a'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Org B', 'e0000000-0000-0000-0000-00000000000e');
insert into public.memberships (org_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', 'owner'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'supervisor'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000c', 'project_manager'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000d', 'accountant'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-00000000000f', 'accountant'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-00000000000e', 'owner');
insert into public.sites (id, org_id, name, address, latitude, longitude, created_by) values
  ('51000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Site 1', 'x', 19.0, 73.0, 'a0000000-0000-0000-0000-00000000000a'),
  ('52000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002', 'Site B', 'x', 19.0, 73.0, 'e0000000-0000-0000-0000-00000000000e');
insert into public.site_assignments (org_id, site_id, user_id, assigned_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-00000000000a'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000c', 'a0000000-0000-0000-0000-00000000000a'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000d', 'a0000000-0000-0000-0000-00000000000a');

create function public.ci_try(p_uid uuid, p_sql text) returns text language plpgsql as $$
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
create function public.ci_read(p_uid uuid, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform test_as(p_uid);
  execute p_sql into v;
  execute 'reset role';
  return v;
end $$;

create function public.ci_id(p_n int) returns uuid language sql immutable as $$
  select ('1c000000-0000-0000-0000-' || lpad(p_n::text, 12, '0'))::uuid
$$;

-- A header from Maharashtra (27). `p_supply` is the site's state.
create function public.ci_head(p_date date, p_supply text default '27', p_gstin text default '27ABCDE1234F1Z5',
                               p_corrects uuid default null) returns jsonb language sql immutable as $$
  select jsonb_build_object(
    'invoice_date', p_date, 'corrects_id', p_corrects,
    'seller_name', 'Org A', 'seller_address', 'Pune', 'seller_gstin', p_gstin, 'seller_state', '27',
    'client_name', 'Client', 'client_address', 'Mumbai', 'client_gstin', '', 'client_state', '27',
    'supply_state', p_supply, 'gst_rate_bp', 1800)
$$;

do $$
declare
  alice uuid := 'a0000000-0000-0000-0000-00000000000a';
  bob   uuid := 'b0000000-0000-0000-0000-00000000000b';
  carol uuid := 'c0000000-0000-0000-0000-00000000000c';
  dave  uuid := 'd0000000-0000-0000-0000-00000000000d';
  eve   uuid := 'e0000000-0000-0000-0000-00000000000e';
  frank uuid := 'f0000000-0000-0000-0000-00000000000f';
  org   text := 'aaaaaaaa-0000-0000-0000-000000000001';
  site  uuid := '51000000-0000-0000-0000-000000000001';
  siteb uuid := '52000000-0000-0000-0000-000000000002';
  -- 2.5 x 1000.33 rounds up to 250083 paise, plus 9.99.
  lines jsonb := '[{"description":"Brickwork","quantity":2.5,"unit":"cum","rate_paise":100033},
                   {"description":"Curing","sac":"9954","quantity":1,"unit":"job","rate_paise":999}]';
  save  text := 'select public.save_client_invoice(%L, %L, %L, %L)';
  issue text := 'select public.issue_client_invoice(%L)';
  one   text := 'select concat_ws('','', taxable_paise, cgst_paise, sgst_paise, igst_paise, round_off_paise, total_paise) from public.client_invoices where id = %L';
  num   text := 'select number from public.client_invoices where id = %L';
  r text;
  u uuid;
begin
  -- Off: nothing is written.
  r := ci_try(alice, format(save, ci_id(1), site, ci_head('2026-12-01'), lines));
  perform test_assert(r like 'PS411%', 'no invoice while off: ' || r);
  r := ci_try(alice, format('select public.set_module_enabled(%L, ''company_invoice'', true)', org));
  perform test_assert(r = 'ok', 'the owner switches the module on: ' || r);

  -- Roles: the owner or the site's accountant.
  foreach u in array array[bob, carol, frank, eve] loop
    r := ci_try(u, format(save, ci_id(1), site, ci_head('2026-12-01'), lines));
    perform test_assert(r like '42501%', 'only the owner or the site accountant: ' || u || ' ' || r);
  end loop;
  r := ci_try(dave, format(save, ci_id(1), site, ci_head('2026-12-01'), lines));
  perform test_assert(r = 'ok', 'the site accountant drafts: ' || r);

  -- Same state: CGST and SGST, the total rounded to the rupee.
  r := ci_read(dave, format(one, ci_id(1)));
  perform test_assert(r = '251082,22597,22597,0,24,296300', 'intra-state money: ' || r);
  -- A draft changes: the site is in another state, so IGST.
  r := ci_try(alice, format(save, ci_id(1), site, ci_head('2026-12-01', '29'), lines));
  perform test_assert(r = 'ok', 'a draft changes: ' || r);
  r := ci_read(alice, format(one, ci_id(1)));
  perform test_assert(r = '251082,0,0,45195,23,296300', 'inter-state money: ' || r);
  r := ci_read(alice, 'select count(*) from public.client_invoice_lines');
  perform test_assert(r = '2', 'saving again replaces the lines: ' || r);

  -- Bad input.
  r := ci_try(alice, format(save, ci_id(9), site, ci_head('2026-12-01'), '[]'::jsonb));
  perform test_assert(r like '22023%', 'an invoice needs a line: ' || r);
  r := ci_try(alice, format(save, ci_id(9), site, ci_head('2026-12-01', '27', '29ABCDE1234F1Z5'), lines));
  perform test_assert(r like '22023%', 'the GSTIN matches the state: ' || r);
  r := ci_try(alice, format(save, ci_id(9), site, ci_head('2026-12-01'),
    '[{"description":"x","quantity":0,"unit":"job","rate_paise":100}]'::jsonb));
  perform test_assert(r like '22023%', 'a quantity is above zero: ' || r);

  -- A draft has no number. No GSTIN, no issue.
  r := ci_read(alice, format(num, ci_id(1)));
  perform test_assert(r is null, 'a draft has no number');
  r := ci_try(alice, format(save, ci_id(2), site, ci_head('2026-12-01', '27', ''), lines));
  perform test_assert(r = 'ok', 'a draft without a GSTIN: ' || r);
  r := ci_try(alice, format(issue, ci_id(2)));
  perform test_assert(r like '23502%', 'issuing needs the GSTIN: ' || r);
  r := ci_try(carol, format(issue, ci_id(1)));
  perform test_assert(r like '42501%', 'a project manager cannot issue: ' || r);

  -- Numbering: in order of issue, per financial year, April to March.
  r := ci_try(dave, format(issue, ci_id(1)));
  perform test_assert(r = 'ok', 'the accountant issues: ' || r);
  r := ci_try(dave, format(issue, ci_id(1)));
  perform test_assert(r = 'ok', 'issued twice is issued once: ' || r);
  r := ci_read(alice, format(num, ci_id(1)));
  perform test_assert(r = 'INV/2026-27/0001', 'the first number: ' || r);
  perform ci_try(alice, format(save, ci_id(3), site, ci_head('2027-03-31'), lines));
  perform ci_try(alice, format(issue, ci_id(3)));
  r := ci_read(alice, format(num, ci_id(3)));
  perform test_assert(r = 'INV/2026-27/0002', 'March is still the same year, with no gap: ' || r);
  perform ci_try(alice, format(save, ci_id(4), site, ci_head('2027-04-01'), lines));
  perform ci_try(alice, format(issue, ci_id(4)));
  r := ci_read(alice, format(num, ci_id(4)));
  perform test_assert(r = 'INV/2027-28/0001', 'April starts again: ' || r);
  -- Another organisation has its own numbers.
  perform ci_try(eve, 'select public.set_module_enabled(''bbbbbbbb-0000-0000-0000-000000000002'', ''company_invoice'', true)');
  perform ci_try(eve, format(save, ci_id(20), siteb, ci_head('2026-12-01'), lines));
  perform ci_try(eve, format(issue, ci_id(20)));
  r := ci_read(eve, format(num, ci_id(20)));
  perform test_assert(r = 'INV/2026-27/0001', 'numbers are per organisation: ' || r);

  -- Issued is locked, even for the table owner.
  r := ci_try(alice, format(save, ci_id(1), site, ci_head('2026-12-01'), lines));
  perform test_assert(r like '55000%', 'an issued invoice does not change: ' || r);
  r := ci_try(alice, format('update public.client_invoices set total_paise = 1 where id = %L', ci_id(1)));
  perform test_assert(r like '42501%', 'no direct update: ' || r);
  begin
    update public.client_invoices set total_paise = 1 where id = ci_id(1);
    perform test_assert(false, 'the owner of the table cannot update an issued invoice');
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.client_invoice_lines where invoice_id = ci_id(1);
    perform test_assert(false, 'nor delete its lines');
  exception when insufficient_privilege then null;
  end;

  -- Credit notes: their own numbers, the invoice's parties and tax, never above the invoice.
  r := ci_try(alice, format(save, ci_id(10), site, ci_head('2027-01-05', '27', '', ci_id(2)), lines));
  perform test_assert(r like '22023%', 'a draft cannot be credited: ' || r);
  r := ci_try(alice, format(save, ci_id(10), site, ci_head('2026-11-30', '27', '', ci_id(1)), lines));
  perform test_assert(r like '22023%', 'not dated before the invoice: ' || r);
  r := ci_try(dave, format(save, ci_id(10), site, ci_head('2027-01-05', '27', '', ci_id(1)), lines));
  perform test_assert(r = 'ok', 'a credit note is drafted: ' || r);
  r := ci_read(alice, format(one, ci_id(10)));
  perform test_assert(r = '251082,0,0,45195,23,296300', 'it keeps the invoice''s IGST: ' || r);
  r := ci_try(dave, format(issue, ci_id(10)));
  perform test_assert(r = 'ok', 'a full credit note is issued: ' || r);
  r := ci_read(alice, format(num, ci_id(10)));
  perform test_assert(r = 'CN/2026-27/0001', 'credit notes number apart: ' || r);
  perform ci_try(alice, format(save, ci_id(11), site, ci_head('2027-01-06', '27', '', ci_id(1)),
    '[{"description":"x","quantity":1,"unit":"job","rate_paise":1}]'::jsonb));
  r := ci_try(alice, format(issue, ci_id(11)));
  perform test_assert(r like '22023%' or r like '23514%', 'nothing is left to credit: ' || r);
  perform ci_try(alice, format(save, ci_id(12), site, ci_head('2027-01-06', '27', '', ci_id(1)),
    '[{"description":"x","quantity":1,"unit":"job","rate_paise":10000}]'::jsonb));
  r := ci_try(alice, format(issue, ci_id(12)));
  perform test_assert(r like '23514%', 'credit notes cannot exceed the invoice: ' || r);

  -- Roles on reading, and hidden amounts.
  r := ci_read(dave, 'select count(*) from public.client_invoices');
  perform test_assert(r::int > 0, 'the site accountant reads them');
  foreach u in array array[bob, carol, frank] loop
    r := ci_read(u, 'select count(*) + (select count(*) from public.client_invoice_lines) from public.client_invoices');
    perform test_assert(r = '0', 'others read nothing: ' || u || ' ' || r);
  end loop;
  r := ci_try(alice, format('select public.set_hide_amounts(%L, %L, true)', org, dave));
  perform test_assert(r = 'ok', 'amounts are hidden from the accountant: ' || r);
  r := ci_read(dave, 'select count(*) + (select count(*) from public.client_invoice_lines) from public.client_invoices');
  perform test_assert(r = '0', 'a hidden-amounts user sees no invoice: ' || r);
  r := ci_try(dave, format(save, ci_id(13), site, ci_head('2026-12-01'), lines));
  perform test_assert(r like '42501%', 'and makes none: ' || r);

  -- Off again: no write.
  perform ci_try(alice, format('select public.set_module_enabled(%L, ''company_invoice'', false)', org));
  r := ci_try(alice, format(issue, ci_id(2)));
  perform test_assert(r like 'PS411%', 'no issue while off: ' || r);
end $$;

rollback;
