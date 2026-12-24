-- Payment requests: the table, sync_payment_requests() through sync_push, review_payment_request(),
-- undo_payment_request() and the two ledger rows a paid request writes (ADR-085).
-- Rows are read back, never assumed. Shim style, no pgTAP.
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
  ('51000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'Site 2', 'x', 19.1, 73.1, 'a0000000-0000-0000-0000-00000000000a'),
  ('51000000-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-000000000002', 'Site B', 'x', 18.0, 72.0, 'e0000000-0000-0000-0000-00000000000e');
insert into public.site_assignments (org_id, site_id, user_id, assigned_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-00000000000a'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000002', 'f0000000-0000-0000-0000-00000000000f', 'a0000000-0000-0000-0000-00000000000a'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000d', 'a0000000-0000-0000-0000-00000000000a'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000009', 'a0000000-0000-0000-0000-00000000000a');
-- Two parties of org A and one of org B, made by the writer, not by hand.
insert into public.parties (id, org_id, name, created_by) values
  ('d1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Sharma Traders', 'a0000000-0000-0000-0000-00000000000a'),
  ('d1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'Gupta Cement', 'a0000000-0000-0000-0000-00000000000a'),
  ('d1000000-0000-0000-0000-0000000000e1', 'bbbbbbbb-0000-0000-0000-000000000002', 'Eve Supplies', 'e0000000-0000-0000-0000-00000000000e');

-- Sharma is owed 2,00,00,000 rupees at site 1 and 1,000 at site 2, and Gupta 5,000 at site 1: a
-- payment above what is owed is refused, so the requests below need bills behind them.
insert into public.party_entries (id, org_id, site_id, party_id, entry_date, kind, amount_paise, recorded_by) values
  ('b1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001',
   'd1000000-0000-0000-0000-000000000001', current_date - 5, 'bill', 1000000000, 'a0000000-0000-0000-0000-00000000000a'),
  ('b1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001',
   'd1000000-0000-0000-0000-000000000001', current_date - 5, 'bill', 1000000000, 'a0000000-0000-0000-0000-00000000000a'),
  ('b1000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000002',
   'd1000000-0000-0000-0000-000000000001', current_date - 5, 'bill', 100000, 'a0000000-0000-0000-0000-00000000000a'),
  ('b1000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001',
   'd1000000-0000-0000-0000-000000000002', current_date - 5, 'bill', 500000, 'a0000000-0000-0000-0000-00000000000a');

-- One request through sync_push as a user: 'verdict / reason'.
create function public.pq_push(p_uid uuid, p_id uuid, p_payload jsonb) returns text language plpgsql as $$
declare r jsonb;
begin
  perform test_as(p_uid);
  r := public.sync_push(jsonb_build_object('version', 1, 'device_id', 'd1', 'records',
         jsonb_build_array(jsonb_build_object('entity', 'payment_requests', 'record_id', p_id, 'payload', p_payload))));
  execute 'reset role';
  return (r -> 'results' -> 0 ->> 'verdict') || ' / ' || coalesce(r -> 'results' -> 0 ->> 'reason', '');
end $$;

-- A payload for site 1 and Sharma Traders, with any field replaced.
create function public.pq_payload(p_paise bigint default 50000, p_note text default 'Cement', p_over jsonb default '{}')
returns jsonb language sql as $$
  select jsonb_build_object('site_id', '51000000-0000-0000-0000-000000000001',
                            'party_id', 'd1000000-0000-0000-0000-000000000001',
                            'amount_paise', p_paise, 'note', p_note) || p_over
$$;

-- Review as a user. Returns 'ok', or the SQLSTATE and message.
create function public.pq_review(p_uid uuid, p_id uuid, p_decision text, p_reason text default null,
                                 p_source text default 'office', p_on date default current_date - 1)
returns text language plpgsql as $$
begin
  perform test_as(p_uid);
  perform public.review_payment_request(p_id, p_decision, p_reason, p_source, p_on);
  execute 'reset role';
  return 'ok';
exception when others then
  execute 'reset role';
  return sqlstate || ': ' || sqlerrm;
end $$;

create function public.pq_undo(p_uid uuid, p_id uuid) returns text language plpgsql as $$
begin
  perform test_as(p_uid);
  perform public.undo_payment_request(p_id);
  execute 'reset role';
  return 'ok';
exception when others then
  execute 'reset role';
  return sqlstate || ': ' || sqlerrm;
end $$;

-- Run one statement as a user. Returns 'ok', or the SQLSTATE.
create function public.pq_sql(p_uid uuid, p_sql text) returns text language plpgsql as $$
begin
  perform test_as(p_uid);
  execute p_sql;
  execute 'reset role';
  return 'ok';
exception when others then
  execute 'reset role';
  return sqlstate;
end $$;

-- --------------------------------------------------------------- structure

do $$ begin
  perform test_assert(
    (select relrowsecurity from pg_class where oid = 'public.payment_requests'::regclass),
    'RLS is enabled on payment_requests');
  perform test_assert(
    not has_table_privilege('authenticated', 'public.payment_requests', 'UPDATE')
    and not has_table_privilege('authenticated', 'public.payment_requests', 'DELETE')
    and not has_table_privilege('authenticated', 'public.payment_requests', 'TRUNCATE'),
    'no client may update, delete or truncate a request');
  perform test_assert(
    has_column_privilege('authenticated', 'public.payment_requests', 'amount_paise', 'INSERT')
    and not has_column_privilege('authenticated', 'public.payment_requests', 'status', 'INSERT')
    and not has_column_privilege('authenticated', 'public.payment_requests', 'cash_entry_id', 'INSERT')
    and not has_column_privilege('authenticated', 'public.payment_requests', 'reviewed_by', 'INSERT'),
    'a client inserts only the columns it decides');
  perform test_assert(
    (select count(*) from pg_trigger where tgrelid = 'public.payment_requests'::regclass
        and tgname = 'payment_requests_audit' and not tgisinternal) = 1,
    'write_audit() is attached');
  perform test_assert(
    (select count(*) from pg_trigger where tgrelid = 'public.payment_requests'::regclass and not tgisinternal
        and ((tgname = 'payment_requests_block_change' and tgtype & 2 <> 0 and tgtype & 8 <> 0 and tgtype & 16 <> 0)
          or (tgname = 'payment_requests_block_truncate' and tgtype & 2 <> 0 and tgtype & 32 <> 0))) = 2
    and (select count(*) from pg_trigger where tgrelid = 'public.payment_requests'::regclass
        and tgname = 'payment_requests_check_amount' and tgtype & 2 = 0 and tgtype & 4 <> 0) = 1,
    'the history guard runs before the write, the overpay check after the insert policy');
  perform test_assert(
    not has_function_privilege('authenticated', 'public.party_owed_paise(uuid, uuid)', 'execute'),
    'no client can read what a party is owed through the helper');
  perform test_assert(
    (select prosecdef and proconfig @> array['search_path=public'] from pg_proc
      where oid = 'public.review_payment_request(uuid, text, text, text, date)'::regprocedure)
    and (select prosecdef and proconfig @> array['search_path=public'] from pg_proc
      where oid = 'public.undo_payment_request(uuid)'::regprocedure)
    and (select prosecdef and proconfig @> array['search_path=public'] from pg_proc
      where oid = 'public.record_party_payment(uuid, uuid, uuid, date, bigint, text, uuid)'::regprocedure),
    'the three writers are security definer with search_path = public');
  perform test_assert(
    (select not prosecdef and proconfig @> array['search_path=public'] from pg_proc
      where oid = 'public.sync_payment_requests(uuid, jsonb)'::regprocedure),
    'the sync handler is security invoker with search_path = public');
  perform test_assert(
    not has_function_privilege('authenticated', 'public.record_party_payment(uuid, uuid, uuid, date, bigint, text, uuid)', 'execute')
    and not has_function_privilege('anon', 'public.record_party_payment(uuid, uuid, uuid, date, bigint, text, uuid)', 'execute'),
    'no client can write a party payment directly');
  perform test_assert(
    not has_function_privilege('anon', 'public.review_payment_request(uuid, text, text, text, date)', 'execute')
    and not has_function_privilege('anon', 'public.undo_payment_request(uuid)', 'execute')
    and has_function_privilege('authenticated', 'public.review_payment_request(uuid, text, text, text, date)', 'execute'),
    'anon cannot review or undo; a signed-in user may try');
end $$;

-- --------------------------------------------------------------- asking

do $$
declare
  r text;
  bob uuid := 'b0000000-0000-0000-0000-00000000000b';
  s1 text := '51000000-0000-0000-0000-000000000001';
begin
  r := public.pq_push(bob, 'f1000000-0000-0000-0000-000000000001', public.pq_payload());
  perform test_assert(r = 'accepted / ', 'the supervisor of the site asks: ' || r);
  perform test_assert(
    (select (status, requested_by, org_id, amount_paise, note) = ('pending', bob, 'aaaaaaaa-0000-0000-0000-000000000001'::uuid, 50000::bigint, 'Cement')
       from public.payment_requests where id = 'f1000000-0000-0000-0000-000000000001'),
    'it is pending, from the caller, in the site''s organisation');

  r := public.pq_push(bob, 'f1000000-0000-0000-0000-000000000001', public.pq_payload());
  perform test_assert(r = 'accepted / ', 'a replay is accepted: ' || r);
  r := public.pq_push(bob, 'f1000000-0000-0000-0000-000000000001', public.pq_payload(50001));
  perform test_assert(r = 'conflict / duplicate', 'the same id with another amount is a conflict: ' || r);
  r := public.pq_push('90000000-0000-0000-0000-000000000009', 'f1000000-0000-0000-0000-000000000001', public.pq_payload());
  perform test_assert(r = 'conflict / duplicate', 'another supervisor''s id is not a replay: ' || r);

  -- Only an assigned supervisor of the site asks.
  r := public.pq_push('f0000000-0000-0000-0000-00000000000f', 'f1000000-0000-0000-0000-000000000002', public.pq_payload());
  perform test_assert(r = 'rejected / permission_denied', 'a supervisor of another site is refused: ' || r);
  r := public.pq_push('c0000000-0000-0000-0000-00000000000c', 'f1000000-0000-0000-0000-000000000002', public.pq_payload());
  perform test_assert(r = 'rejected / permission_denied', 'a project manager is refused: ' || r);
  r := public.pq_push('d0000000-0000-0000-0000-00000000000d', 'f1000000-0000-0000-0000-000000000002', public.pq_payload());
  perform test_assert(r = 'rejected / permission_denied', 'an accountant is refused: ' || r);
  r := public.pq_push('a0000000-0000-0000-0000-00000000000a', 'f1000000-0000-0000-0000-000000000002', public.pq_payload());
  perform test_assert(r = 'rejected / permission_denied', 'the owner pays directly and is not asked: ' || r);
  r := public.pq_push('e0000000-0000-0000-0000-00000000000e', 'f1000000-0000-0000-0000-000000000002', public.pq_payload());
  perform test_assert(r = 'rejected / permission_denied', 'another organisation is refused: ' || r);
  perform test_assert(not exists (select 1 from public.payment_requests where id = 'f1000000-0000-0000-0000-000000000002'),
    'a refused request writes nothing');

  -- Payload rules.
  r := public.pq_push(bob, 'f1000000-0000-0000-0000-000000000003', public.pq_payload(p_over => '{"party_id": null}'));
  perform test_assert(r = 'rejected / invalid_input', 'a missing party is rejected: ' || r);
  r := public.pq_push(bob, 'f1000000-0000-0000-0000-000000000003', public.pq_payload(p_over => '{"amount_paise": "500"}'));
  perform test_assert(r = 'rejected / invalid_input', 'an amount sent as text is rejected: ' || r);
  r := public.pq_push(bob, 'f1000000-0000-0000-0000-000000000003', public.pq_payload(0));
  perform test_assert(r = 'rejected / invalid_input', 'a zero amount is rejected: ' || r);
  r := public.pq_push(bob, 'f1000000-0000-0000-0000-000000000003', public.pq_payload(1000000001));
  perform test_assert(r = 'rejected / invalid_input', 'more than one crore rupees is rejected: ' || r);
  r := public.pq_push(bob, 'f1000000-0000-0000-0000-000000000003', public.pq_payload(p_note => repeat('n', 501)));
  perform test_assert(r = 'rejected / invalid_input', 'a note over 500 characters is rejected: ' || r);
  r := public.pq_push(bob, 'f1000000-0000-0000-0000-000000000004', public.pq_payload(p_note => '   '));
  perform test_assert(r = 'accepted / '
    and (select note from public.payment_requests where id = 'f1000000-0000-0000-0000-000000000004') is null,
    'a blank note is stored as none: ' || r);
  r := public.pq_push(bob, 'f1000000-0000-0000-0000-000000000005',
                      public.pq_payload(p_over => '{"party_id": "d1000000-0000-0000-0000-0000000000ff"}'));
  perform test_assert(r = 'retryable_error / missing_parent', 'a party not held yet is retried: ' || r);
  r := public.pq_push(bob, 'f1000000-0000-0000-0000-000000000005',
                      public.pq_payload(p_over => '{"party_id": "d1000000-0000-0000-0000-0000000000e1"}'));
  perform test_assert(r = 'retryable_error / missing_parent', 'another organisation''s party is never accepted: ' || r);
  perform test_assert(not exists (select 1 from public.payment_requests where id = 'f1000000-0000-0000-0000-000000000005'),
    'neither wrote a request');
end $$;

-- A client cannot write the review columns, or ask as someone else, by a direct insert.
do $$
declare r text;
begin
  r := public.pq_sql('b0000000-0000-0000-0000-00000000000b',
    $q$ insert into public.payment_requests (id, org_id, site_id, party_id, amount_paise, requested_by)
        values ('f1000000-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000001',
                '51000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 100,
                'b0000000-0000-0000-0000-00000000000b') $q$);
  perform test_assert(r = 'ok', 'a supervisor may insert a request as themselves: ' || r);
  r := public.pq_sql('b0000000-0000-0000-0000-00000000000b',
    $q$ insert into public.payment_requests (id, org_id, site_id, party_id, amount_paise, requested_by)
        values ('f1000000-0000-0000-0000-0000000000a2', 'aaaaaaaa-0000-0000-0000-000000000001',
                '51000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 100,
                'c0000000-0000-0000-0000-00000000000c') $q$);
  perform test_assert(r = '42501', 'not as someone else: ' || r);
  r := public.pq_sql('b0000000-0000-0000-0000-00000000000b',
    $q$ insert into public.payment_requests (id, org_id, site_id, party_id, amount_paise, requested_by, status)
        values ('f1000000-0000-0000-0000-0000000000a3', 'aaaaaaaa-0000-0000-0000-000000000001',
                '51000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 100,
                'b0000000-0000-0000-0000-00000000000b', 'paid') $q$);
  perform test_assert(r = '42501', 'not already paid: ' || r);
  r := public.pq_sql('b0000000-0000-0000-0000-00000000000b',
    $q$ update public.payment_requests set amount_paise = 1 where id = 'f1000000-0000-0000-0000-000000000001' $q$);
  perform test_assert(r = '42501', 'a supervisor cannot edit a request: ' || r);
  r := public.pq_sql('a0000000-0000-0000-0000-00000000000a',
    $q$ delete from public.payment_requests where id = 'f1000000-0000-0000-0000-000000000001' $q$);
  perform test_assert(r = '42501', 'not even the owner can delete one: ' || r);
end $$;

-- Who reads requests.
do $$
declare n bigint;
begin
  perform test_as('b0000000-0000-0000-0000-00000000000b');
  select count(*) into n from public.payment_requests;
  execute 'reset role';
  perform test_assert(n = 3, 'the supervisor reads the requests of the site: ' || n);
  perform test_as('d0000000-0000-0000-0000-00000000000d');
  select count(*) into n from public.payment_requests;
  execute 'reset role';
  perform test_assert(n = 3, 'an accountant of the site reads them: ' || n);
  perform test_as('a0000000-0000-0000-0000-00000000000a');
  select count(*) into n from public.payment_requests;
  execute 'reset role';
  perform test_assert(n = 3, 'the owner reads them: ' || n);
  perform test_as('f0000000-0000-0000-0000-00000000000f');
  select count(*) into n from public.payment_requests;
  execute 'reset role';
  perform test_assert(n = 0, 'a supervisor of another site reads none');
  perform test_as('c0000000-0000-0000-0000-00000000000c');
  select count(*) into n from public.payment_requests;
  execute 'reset role';
  perform test_assert(n = 0, 'a project manager reads none');
  perform test_as('e0000000-0000-0000-0000-00000000000e');
  select count(*) into n from public.payment_requests;
  execute 'reset role';
  perform test_assert(n = 0, 'another organisation reads none');
end $$;

-- -------------------------------------------------------------- declining

do $$
declare
  r text;
  own uuid := 'a0000000-0000-0000-0000-00000000000a';
  acc uuid := 'd0000000-0000-0000-0000-00000000000d';
  rq  uuid := 'f1000000-0000-0000-0000-000000000004';
begin
  r := public.pq_review('b0000000-0000-0000-0000-00000000000b', rq, 'declined', 'No');
  perform test_assert(r like '42501:%', 'a supervisor cannot review: ' || r);
  r := public.pq_review('c0000000-0000-0000-0000-00000000000c', rq, 'declined', 'No');
  perform test_assert(r like '42501:%', 'a project manager cannot: ' || r);
  r := public.pq_review('e0000000-0000-0000-0000-00000000000e', rq, 'declined', 'No');
  perform test_assert(r like '42501:%', 'another organisation cannot: ' || r);
  r := public.pq_review(own, 'f1000000-0000-0000-0000-0000000000ee', 'declined', 'No');
  perform test_assert(r like '42501:%', 'an unknown request is the same refusal: ' || r);
  r := public.pq_review(own, rq, 'approved');
  perform test_assert(r like '22023:%', 'only paid or declined are decisions: ' || r);
  r := public.pq_review(own, rq, 'declined');
  perform test_assert(r like '22023:%', 'a decline needs a reason: ' || r);
  r := public.pq_review(own, rq, 'declined', repeat('r', 1001));
  perform test_assert(r like '22023:%', 'a reason over 1000 characters is refused: ' || r);

  r := public.pq_review(acc, rq, 'declined', '  Not due yet ');
  perform test_assert(r = 'ok', 'an accountant of the site declines with a reason: ' || r);
  perform test_assert(
    (select (status, reviewed_by, reason, cash_entry_id is null) = ('declined', acc, 'Not due yet', true)
       from public.payment_requests where id = rq),
    'the request holds who declined it and why');
  r := public.pq_review(own, rq, 'declined', 'Other words');
  perform test_assert(r = 'ok'
    and (select reason from public.payment_requests where id = rq) = 'Not due yet',
    'a repeated decline is a replay and keeps the first reason: ' || r);
  r := public.pq_review(own, rq, 'paid');
  perform test_assert(r like '55000:%', 'a declined request cannot be paid: ' || r);
  r := public.pq_undo(own, rq);
  perform test_assert(r like '55000:%', 'a declined request cannot be undone: ' || r);
  perform test_assert(not exists (select 1 from public.cash_entries) and not exists (select 1 from public.party_entries where kind = 'payment'),
    'declining wrote nothing to either ledger');
end $$;

-- ---------------------------------------------------------------- paying

do $$
declare
  r text; t record; n bigint;
  own uuid := 'a0000000-0000-0000-0000-00000000000a';
  s1  uuid := '51000000-0000-0000-0000-000000000001';
  sharma uuid := 'd1000000-0000-0000-0000-000000000001';
  rq  uuid := 'f1000000-0000-0000-0000-000000000001';
  q   public.payment_requests;
  c   public.cash_entries;
  e   public.party_entries;
begin
  r := public.pq_review('b0000000-0000-0000-0000-00000000000b', rq, 'paid');
  perform test_assert(r like '42501:%', 'a supervisor cannot mark paid: ' || r);

  r := public.pq_review(own, rq, 'paid');
  perform test_assert(r = 'ok', 'the owner marks it paid: ' || r);
  select * into q from public.payment_requests where id = rq;
  perform test_assert(q.status = 'paid' and q.reviewed_by = own and q.reason is null, 'the request is paid, by the owner');

  select * into c from public.cash_entries where id = q.cash_entry_id;
  perform test_assert(c.category = 'other' and c.amount_paise = 50000 and c.source = 'office' and c.site_id = s1
                      and c.entry_date = current_date - 1 and c.reverses_id is null and c.recorded_by = own,
    'a cash entry: other, the amount, the day given, tagged office, by the owner');
  perform test_assert(c.note = 'Payment to Sharma Traders - Cement', 'its note names the party and the request: ' || c.note);
  select * into e from public.party_entries where id = q.party_entry_id;
  perform test_assert(e.kind = 'payment' and e.amount_paise = 50000 and e.party_id = sharma and e.site_id = s1
                      and e.entry_date = c.entry_date and e.reverses_id is null and e.recorded_by = own and e.note = 'Cement',
    'a payment in the party''s account, of the same day and amount');

  -- The party account: a debit, no credit.
  perform test_as(own);
  select * into t from public.party_balances where site_id = s1 and party_id = sharma;
  execute 'reset role';
  perform test_assert(t.debit_paise = 50000 and t.credit_paise = 2000000000 and t.balance_paise = 2000000000 - 50000,
    'the payment reduces what is owed: ' || t.debit_paise || '|' || t.credit_paise || '|' || t.balance_paise);

  -- An office entry stays out of the site's box.
  perform test_as(own);
  select coalesce(sum(out_paise), 0) into n from public.cash_book_days where site_id = s1;
  execute 'reset role';
  perform test_assert(n = 0, 'the site''s box did not move: ' || n);

  -- A replay is no second payment.
  r := public.pq_review(own, rq, 'paid');
  perform test_assert(r = 'ok', 'marking it paid again is a replay: ' || r);
  perform test_assert((select count(*) from public.cash_entries) = 1 and (select count(*) from public.party_entries where kind = 'payment') = 1,
    'one cash entry and one payment, however often it is marked');
  r := public.pq_review(own, rq, 'declined', 'Changed my mind');
  perform test_assert(r like '55000:%', 'a paid request cannot be declined: ' || r);
end $$;

-- Paying from the site's box, a bad tag, a future day and a day by default.
do $$
declare
  r text; n bigint;
  own uuid := 'a0000000-0000-0000-0000-00000000000a';
  acc uuid := 'd0000000-0000-0000-0000-00000000000d';
  bob uuid := 'b0000000-0000-0000-0000-00000000000b';
  s1  uuid := '51000000-0000-0000-0000-000000000001';
  q   public.payment_requests;
begin
  perform public.pq_push(bob, 'f1000000-0000-0000-0000-000000000010', public.pq_payload(30000, 'Sand'));
  perform public.pq_push(bob, 'f1000000-0000-0000-0000-000000000011', public.pq_payload(7000, null));

  r := public.pq_review(own, 'f1000000-0000-0000-0000-000000000010', 'paid', null, 'bogus');
  perform test_assert(r like '22023:%', 'an unknown tag is refused: ' || r);
  r := public.pq_review(own, 'f1000000-0000-0000-0000-000000000010', 'paid', null, 'office', current_date + 5);
  perform test_assert(r like '22023:%', 'a day in the future is refused: ' || r);
  perform test_assert((select status from public.payment_requests where id = 'f1000000-0000-0000-0000-000000000010') = 'pending'
                      and (select count(*) from public.cash_entries) = 1
                      and (select count(*) from public.party_entries where kind = 'payment') = 1,
    'a refused payment leaves the request pending and writes to neither ledger');

  r := public.pq_review(acc, 'f1000000-0000-0000-0000-000000000010', 'paid', null, 'site');
  perform test_assert(r = 'ok', 'an accountant pays from the site''s box: ' || r);
  select * into q from public.payment_requests where id = 'f1000000-0000-0000-0000-000000000010';
  perform test_assert((select source from public.cash_entries where id = q.cash_entry_id) = 'site',
    'its cash entry is tagged site');
  perform test_as(own);
  select coalesce(sum(out_paise), 0) into n from public.cash_book_days where site_id = s1;
  execute 'reset role';
  perform test_assert(n = 30000, 'the site''s box moved by the amount: ' || n);

  r := public.pq_review(own, 'f1000000-0000-0000-0000-000000000011', 'paid', null, 'office', null);
  perform test_assert(r = 'ok', 'with no day given, today is used: ' || r);
  select * into q from public.payment_requests where id = 'f1000000-0000-0000-0000-000000000011';
  perform test_assert((select entry_date from public.cash_entries where id = q.cash_entry_id)
                      between current_date - 1 and current_date + 1, 'the day is today in India');
  perform test_assert((select note from public.cash_entries where id = q.cash_entry_id) = 'Payment to Sharma Traders',
    'a request with no note gives a note with just the party');
end $$;

-- A site that was archived after the request takes no payment.
do $$
declare
  r text;
  own uuid := 'a0000000-0000-0000-0000-00000000000a';
  frank uuid := 'f0000000-0000-0000-0000-00000000000f';
begin
  perform public.pq_push(frank, 'f1000000-0000-0000-0000-000000000020',
    public.pq_payload(p_over => '{"site_id": "51000000-0000-0000-0000-000000000002"}'));
  perform test_assert(exists (select 1 from public.payment_requests where id = 'f1000000-0000-0000-0000-000000000020'),
    'a request at site 2');
  perform test_as(own);
  perform public.archive_site('51000000-0000-0000-0000-000000000002');
  execute 'reset role';
  r := public.pq_review(own, 'f1000000-0000-0000-0000-000000000020', 'paid');
  perform test_assert(r like '55000:%', 'the owner cannot pay at an archived site: ' || r);
  perform test_assert((select status from public.payment_requests where id = 'f1000000-0000-0000-0000-000000000020') = 'pending',
    'the request stays pending');
  r := public.pq_review(own, 'f1000000-0000-0000-0000-000000000020', 'declined', 'Site closed');
  perform test_assert(r = 'ok', 'but it can still be declined: ' || r);
end $$;

-- ------------------------------------------------------------------ undoing

do $$
declare
  r text; t record; n bigint;
  own uuid := 'a0000000-0000-0000-0000-00000000000a';
  s1  uuid := '51000000-0000-0000-0000-000000000001';
  sharma uuid := 'd1000000-0000-0000-0000-000000000001';
  rq  uuid := 'f1000000-0000-0000-0000-000000000001';
  q   public.payment_requests;
begin
  r := public.pq_undo('b0000000-0000-0000-0000-00000000000b', rq);
  perform test_assert(r like '42501:%', 'a supervisor cannot undo a payment: ' || r);
  r := public.pq_undo('e0000000-0000-0000-0000-00000000000e', rq);
  perform test_assert(r like '42501:%', 'another organisation cannot: ' || r);
  r := public.pq_undo(own, 'f1000000-0000-0000-0000-000000000003');
  perform test_assert(r like '42501:%', 'an unknown request is the same refusal: ' || r);
  r := public.pq_undo(own, 'f1000000-0000-0000-0000-0000000000a1');
  perform test_assert(r like '55000:%', 'a request still pending cannot be undone: ' || r);

  r := public.pq_undo('d0000000-0000-0000-0000-00000000000d', rq);
  perform test_assert(r = 'ok', 'an accountant of the site undoes a payment: ' || r);
  select * into q from public.payment_requests where id = rq;
  perform test_assert(q.status = 'undone' and q.undone_by = 'd0000000-0000-0000-0000-00000000000d' and q.undone_at is not null,
    'the request holds who undid it');
  perform test_assert(
    exists (select 1 from public.cash_entries where reverses_id = q.cash_entry_id and amount_paise = 50000 and source = 'office')
    and exists (select 1 from public.party_entries where reverses_id = q.party_entry_id and kind = 'payment' and amount_paise = 50000),
    'both rows are cancelled by reversal rows, and both are still there');
  perform test_assert(exists (select 1 from public.cash_entries where id = q.cash_entry_id)
                      and exists (select 1 from public.party_entries where id = q.party_entry_id),
    'the paid rows are not edited or removed');

  perform test_as(own);
  select * into t from public.party_balances where site_id = s1 and party_id = sharma;
  execute 'reset role';
  -- Two other requests were paid on this party: 30000 and 7000.
  perform test_assert(t.debit_paise = 37000, 'the undone payment no longer counts: ' || t.debit_paise);

  r := public.pq_undo(own, rq);
  perform test_assert(r = 'ok', 'undoing again is a replay: ' || r);
  perform test_assert((select count(*) from public.party_entries where reverses_id is not null) = 1
                      and (select count(*) from public.cash_entries where reverses_id is not null) = 1,
    'one reversal each, however often it is undone');
  r := public.pq_review(own, rq, 'paid');
  perform test_assert(r like '55000:%', 'an undone request cannot be paid again: ' || r);

  -- Undoing a payment made from the site's box puts the box back.
  r := public.pq_undo(own, 'f1000000-0000-0000-0000-000000000010');
  perform test_assert(r = 'ok', 'a payment from the site box is undone: ' || r);
  perform test_as(own);
  select coalesce(sum(out_paise), 0) into n from public.cash_book_days where site_id = s1;
  execute 'reset role';
  perform test_assert(n = 0, 'the site''s box is back: ' || n);
end $$;

-- A request cannot be marked paid by hand without its two ledger rows.
do $$
declare blocked boolean := false;
begin
  begin
    update public.payment_requests set status = 'paid' where id = 'f1000000-0000-0000-0000-0000000000a1';
  exception when check_violation then blocked := true;
  end;
  perform test_assert(blocked, 'a request cannot be marked paid without its two ledger rows');
end $$;

-- ------------------------------------------- never more than what is owed

do $$
declare
  r text; n bigint;
  own uuid := 'a0000000-0000-0000-0000-00000000000a';
  bob uuid := 'b0000000-0000-0000-0000-00000000000b';
  s1 text := '51000000-0000-0000-0000-000000000001';
  patel text := 'd1000000-0000-0000-0000-0000000000a1';
begin
  -- Patel has one bill of 10,000 at site 1.
  insert into public.parties (id, org_id, name, created_by)
    values (patel::uuid, 'aaaaaaaa-0000-0000-0000-000000000001', 'Patel Hardware', own);
  insert into public.party_entries (id, org_id, site_id, party_id, entry_date, kind, amount_paise, recorded_by)
    values ('b1000000-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000001', s1::uuid, patel::uuid,
            current_date - 3, 'bill', 10000, own);

  r := public.pq_push(bob, 'f1000000-0000-0000-0000-000000000040',
         public.pq_payload(10001, 'Too much', jsonb_build_object('party_id', patel)));
  perform test_assert(r = 'rejected / invalid_input', 'a request above what is owed is refused: ' || r);
  perform test_assert(not exists (select 1 from public.payment_requests where id = 'f1000000-0000-0000-0000-000000000040'),
    'and nothing is written');
  r := public.pq_push(bob, 'f1000000-0000-0000-0000-000000000041',
         public.pq_payload(6000, 'First', jsonb_build_object('party_id', patel)));
  perform test_assert(r = 'accepted / ', 'a request of part of what is owed is accepted: ' || r);
  r := public.pq_push(bob, 'f1000000-0000-0000-0000-000000000042',
         public.pq_payload(6000, 'Second', jsonb_build_object('party_id', patel)));
  perform test_assert(r = 'accepted / ', 'so is a second one, since neither is paid yet: ' || r);

  r := public.pq_review(own, 'f1000000-0000-0000-0000-000000000041', 'paid');
  perform test_assert(r = 'ok', 'the first is paid: ' || r);
  r := public.pq_review(own, 'f1000000-0000-0000-0000-000000000042', 'paid');
  perform test_assert(r like '23514:%', 'the second is refused: only 4000 is left to pay: ' || r);
  perform test_assert((select status from public.payment_requests where id = 'f1000000-0000-0000-0000-000000000042') = 'pending',
    'it stays pending');
  select count(*) into n from public.party_entries where party_id = patel::uuid and kind = 'payment';
  perform test_assert(n = 1, 'only one payment was written: ' || n);
  r := public.pq_review(own, 'f1000000-0000-0000-0000-000000000042', 'declined', 'Not owed any more');
  perform test_assert(r = 'ok', 'it can still be declined: ' || r);

  -- Once the first payment is undone, the amount is owed again.
  r := public.pq_push(bob, 'f1000000-0000-0000-0000-000000000043',
         public.pq_payload(7000, 'Third', jsonb_build_object('party_id', patel)));
  perform test_assert(r = 'rejected / invalid_input', '7000 is above the 4000 still owed: ' || r);
  r := public.pq_undo(own, 'f1000000-0000-0000-0000-000000000041');
  perform test_assert(r = 'ok', 'the first payment is undone: ' || r);
  r := public.pq_push(bob, 'f1000000-0000-0000-0000-000000000043',
         public.pq_payload(7000, 'Third', jsonb_build_object('party_id', patel)));
  perform test_assert(r = 'accepted / ', 'now 7000 is within the 10000 owed: ' || r);

  -- A site that owes nothing to a party takes no request for it.
  r := public.pq_push(bob, 'f1000000-0000-0000-0000-000000000044',
         public.pq_payload(1, 'Nothing owed', jsonb_build_object('party_id', 'd1000000-0000-0000-0000-000000000002',
                                                                  'site_id', s1)));
  perform test_assert(r = 'accepted / ', 'Gupta is owed 5000 at site 1, so 1 is fine: ' || r);
end $$;

-- ------------------------------------------------------ a request is history

do $$
declare
  r text;
  q uuid := 'f1000000-0000-0000-0000-000000000041';
begin
  begin
    delete from public.payment_requests where id = q;
    r := 'ok';
  exception when others then r := sqlstate;
  end;
  perform test_assert(r = '42501', 'a request is not deleted, even by the table owner: ' || r);
  begin
    truncate public.payment_requests cascade;
    r := 'ok';
  exception when others then r := sqlstate;
  end;
  perform test_assert(r = '42501', 'nor truncated: ' || r);
  begin
    update public.payment_requests set amount_paise = 1 where id = q;
    r := 'ok';
  exception when others then r := sqlstate;
  end;
  perform test_assert(r = '42501', 'what was asked is not changed: ' || r);
  begin
    update public.payment_requests set requested_by = 'a0000000-0000-0000-0000-00000000000a' where id = q;
    r := 'ok';
  exception when others then r := sqlstate;
  end;
  perform test_assert(r = '42501', 'nor who asked: ' || r);
  begin
    update public.payment_requests set cash_entry_id = (select id from public.cash_entries limit 1) where id = q;
    r := 'ok';
  exception when others then r := sqlstate;
  end;
  perform test_assert(r = '42501', 'nor the ledger row it links: ' || r);
end $$;

-- ------------------------------------------------- ADR-085 M9 and M5

do $$
declare
  r text; q public.payment_requests;
  own uuid := 'a0000000-0000-0000-0000-00000000000a';
  acc uuid := 'd0000000-0000-0000-0000-00000000000d';
  bob uuid := 'b0000000-0000-0000-0000-00000000000b';
  frank uuid := 'f0000000-0000-0000-0000-00000000000f';
  eve uuid := 'e0000000-0000-0000-0000-00000000000e';
  s1 uuid := '51000000-0000-0000-0000-000000000001';
  patel uuid := 'd1000000-0000-0000-0000-0000000000a1';
  rq uuid := 'f1000000-0000-0000-0000-000000000050';
  rq2 uuid := 'f1000000-0000-0000-0000-000000000052';
  cancel text;
  n bigint;
begin
  -- A caller who may not ask learns nothing about what is owed, however they try.
  r := public.pq_push(frank, 'f1000000-0000-0000-0000-000000000051',
         public.pq_payload(999999, 'Probe', jsonb_build_object('party_id', patel)));
  perform test_assert(r = 'rejected / permission_denied', 'no amount check before permission: ' || r);
  r := public.pq_sql(frank, format(
    'insert into public.payment_requests (id, org_id, site_id, party_id, amount_paise, requested_by) values (%L, %L, %L, %L, 999999, %L)',
    'f1000000-0000-0000-0000-000000000051', 'aaaaaaaa-0000-0000-0000-000000000001', s1, patel, frank));
  perform test_assert(r = '42501', 'nor by a direct insert: ' || r);

  -- Cancelling the bill behind a pending request leaves nothing to pay, and the refusal names no amount.
  r := public.pq_sql(own, format('select public.apply_party_bill(gen_random_uuid(), %L, %L, %L, 10000, null, %L)',
         s1, patel, current_date - 3, 'b1000000-0000-0000-0000-0000000000a1'));
  perform test_assert(r = 'ok', 'the bill is cancelled: ' || r);
  r := public.pq_review(own, 'f1000000-0000-0000-0000-000000000043', 'paid');
  perform test_assert(r = '23514: the request is more than the site owes this party', 'refused with no amount: ' || r);
  perform test_assert(
    (select count(*) from pg_trigger where tgrelid = 'public.party_entries'::regclass
        and tgname = 'party_entries_lock_balance' and not tgisinternal) = 1,
    'a bill reversal waits for a payment in progress');

  -- Cash that paid a request is not cancelled by itself, only by Undo.
  perform public.pq_push(bob, rq, public.pq_payload(100));
  r := public.pq_review(own, rq, 'paid');
  perform test_assert(r = 'ok', 'paid: ' || r);
  select * into q from public.payment_requests where id = rq;
  cancel := format('select public.apply_cash_entry(gen_random_uuid(), %L, %L, ''other'', 100, null, %L, ''office'')',
                   s1, current_date - 1, q.cash_entry_id);
  r := public.pq_sql(own, cancel);
  perform test_assert(r = '23514', 'the owner cannot cancel it: ' || r);
  r := public.pq_sql(acc, cancel);
  perform test_assert(r = '23514', 'nor an accountant: ' || r);
  perform test_assert(not exists (select 1 from public.cash_entries where reverses_id = q.cash_entry_id),
    'no reversal was written');
  r := public.pq_undo(own, rq);
  perform test_assert(r = 'ok', 'Undo still reverses both: ' || r);

  -- The back-date limit covers paying and undoing (M5).
  perform test_as(own);
  perform public.set_backdate_limit(s1, acc, 0);
  execute 'reset role';
  perform public.pq_push(bob, rq2, public.pq_payload(100));
  r := public.pq_review(acc, rq2, 'paid');
  perform test_assert(r like 'PS410:%', 'an accountant cannot pay on an earlier day: ' || r);
  perform test_assert((select status from public.payment_requests where id = rq2) = 'pending', 'it stays pending');
  r := public.pq_review(own, rq2, 'paid');
  perform test_assert(r = 'ok', 'the owner is exempt: ' || r);
  r := public.pq_undo(acc, rq2);
  perform test_assert(r like 'PS410:%', 'nor undo one: ' || r);
  perform test_assert((select status from public.payment_requests where id = rq2) = 'paid', 'it stays paid');

  -- The published view follows the table's RLS.
  perform test_assert(
    (select reloptions @> array['security_invoker=true'] from pg_class where oid = 'public.payment_request_status'::regclass)
    and not has_table_privilege('anon', 'public.payment_request_status', 'select'),
    'payment_request_status is security_invoker and closed to anon');
  perform test_as(bob);
  select count(*) into n from public.payment_request_status where id = rq;
  execute 'reset role';
  perform test_assert(n = 1, 'the site''s supervisor reads it');
  perform test_as(eve);
  select count(*) into n from public.payment_request_status;
  execute 'reset role';
  perform test_assert(n = 0, 'another organisation reads nothing');
end $$;

rollback;
