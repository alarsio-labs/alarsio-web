-- Site cash statement (issue #471): the rows it lists add up to the cash book's balance, with office
-- entries and cancellations, and a user with hidden amounts reads none of it.
begin;

-- Org A: alice owner, dave accountant on the one site.
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@x'),
  ('d0000000-0000-0000-0000-00000000000d', 'dave@x');
insert into public.organizations (id, name, created_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Org A', 'a0000000-0000-0000-0000-00000000000a');
insert into public.memberships (org_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', 'owner'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000d', 'accountant');
insert into public.sites (id, org_id, name, address, latitude, longitude, created_by) values
  ('51000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Site 1', 'x', 19.0, 73.0,
   'a0000000-0000-0000-0000-00000000000a');
insert into public.site_assignments (org_id, site_id, user_id, assigned_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001',
   'd0000000-0000-0000-0000-00000000000d', 'a0000000-0000-0000-0000-00000000000a');
insert into public.workers (id, org_id, code, full_name, trade, pay_type, created_by) values
  ('77000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'W-001', 'Ravi', 'mason', 'daily',
   'a0000000-0000-0000-0000-00000000000a');
insert into public.worker_site_assignments (org_id, worker_id, site_id, assigned_by, assigned_at) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '77000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001',
   'a0000000-0000-0000-0000-00000000000a', now() - interval '30 days');

do $$
declare
  org uuid := 'aaaaaaaa-0000-0000-0000-000000000001';
  site uuid := '51000000-0000-0000-0000-000000000001';
  alice uuid := 'a0000000-0000-0000-0000-00000000000a';
  dave uuid := 'd0000000-0000-0000-0000-00000000000d';
  worker uuid := '77000000-0000-0000-0000-000000000001';
  day date := current_date - 1;
  credit bigint; debit bigint; advances bigint; months bigint; days bigint; n bigint;
  head_credit bigint; head_debit bigint;
begin
  perform test_as(alice);
  perform apply_cash_entry('c5000000-0000-0000-0000-000000000001', site, day, 'received', 500000);
  perform apply_cash_entry('c5000000-0000-0000-0000-000000000002', site, day, 'food', 10000);
  perform apply_cash_entry('c5000000-0000-0000-0000-000000000003', site, day, 'material', 70000, null, null, 'office');
  perform apply_cash_entry('c5000000-0000-0000-0000-000000000004', site, day, 'transport', 30000);
  perform apply_cash_entry('c5000000-0000-0000-0000-000000000005', site, day, 'transport', 30000, null,
                           'c5000000-0000-0000-0000-000000000004');
  perform apply_worker_advance('c5000000-0000-0000-0000-0000000000a1', site, worker, day, 20000);
  perform apply_worker_advance('c5000000-0000-0000-0000-0000000000a2', site, worker, day, 4000);
  perform apply_worker_advance('c5000000-0000-0000-0000-0000000000a3', site, worker, day, 4000, null,
                               'c5000000-0000-0000-0000-0000000000a2');

  -- The statement's rule (lib/cash/statement.ts): office is both sides, "received" is credit,
  -- the rest and the advances are debit, and a cancellation is negative.
  select sum(case when source = 'office' or category = 'received'
                  then case when reverses_id is null then amount_paise else -amount_paise end else 0 end),
         sum(case when source = 'office' or category <> 'received'
                  then case when reverses_id is null then amount_paise else -amount_paise end else 0 end)
    into credit, debit
    from cash_entries where site_id = site;
  select sum(case when reverses_id is null then amount_paise else -amount_paise end) into advances
    from worker_advance_lines where site_id = site and recorded_by = alice;
  select sum(in_paise - out_paise - advances_paise) into months from cash_book_totals where site_id = site;
  select sum(in_paise - out_paise - advances_paise) into days from cash_book_days where site_id = site;
  -- The company dashboard's view (#469) gives the same two sides.
  select sum(paise) filter (where source = 'office' or head = 'received'),
         sum(paise) filter (where head <> 'received')
    into head_credit, head_debit
    from cash_book_heads where site_id = site;
  execute 'reset role';

  perform test_assert(credit = 570000 and debit = 80000, 'both sides carry the office entry: ' || credit || ' / ' || debit);
  perform test_assert(advances = 20000, 'the view names who entered each advance, cancellations netted: ' || advances);
  perform test_assert(credit - debit - advances = 470000 and months = 470000 and days = 470000,
    'the statement balances with the cash book: ' || (credit - debit - advances) || ', ' || months || ', ' || days);
  -- Debit here includes the advances, as the statement page does.
  perform test_assert(head_credit = 570000 and head_debit = 100000,
    'the per-head view matches the statement: ' || head_credit || ' / ' || head_debit);

  perform test_as(alice);
  perform set_hide_amounts(org, dave, true);
  execute 'reset role';
  perform test_as(dave);
  select (select count(*) from cash_entries) + (select count(*) from worker_advance_lines)
       + (select count(*) from cash_book_totals) + (select count(*) from cash_book_days)
       + (select count(*) from cash_book_heads) into n;
  execute 'reset role';
  perform test_assert(n = 0, 'a hidden-amounts user reads nothing of the statement: ' || n);
end $$;

rollback;
