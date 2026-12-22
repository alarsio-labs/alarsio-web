-- Party ledger, part 1: parties, bills, party_balances and the two sync handlers (ADR-085).
-- Rows are read back, never assumed. Shim style, no pgTAP.
begin;

-- Org A: alice owner, carol PM, bob supervisor (site 1), frank supervisor (site 2 only),
-- dave accountant (site 1). Org B: eve owner.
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
  ('aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000c', 'project_manager'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'supervisor'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000d', 'accountant'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-00000000000f', 'supervisor'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-00000000000e', 'owner');
insert into public.sites (id, org_id, name, address, latitude, longitude, created_by) values
  ('51000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Site 1', 'x', 19.0, 73.0, 'a0000000-0000-0000-0000-00000000000a'),
  ('51000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'Site 2', 'x', 19.1, 73.1, 'a0000000-0000-0000-0000-00000000000a'),
  ('51000000-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-000000000002', 'Site B', 'x', 18.0, 72.0, 'e0000000-0000-0000-0000-00000000000e');
insert into public.site_assignments (org_id, site_id, user_id, assigned_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-00000000000a'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000002', 'f0000000-0000-0000-0000-00000000000f', 'a0000000-0000-0000-0000-00000000000a'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000d', 'a0000000-0000-0000-0000-00000000000a');

-- Try apply_party as a user. Returns 'ok', or the SQLSTATE and message.
create function public.pl_party(p_uid uuid, p_id uuid, p_name text,
                                p_site uuid default '51000000-0000-0000-0000-000000000001')
returns text language plpgsql as $$
begin
  perform test_as(p_uid);
  perform public.apply_party(p_id, p_site, p_name);
  execute 'reset role';
  return 'ok';
exception when others then
  execute 'reset role';
  return sqlstate || ': ' || sqlerrm;
end $$;

-- Try apply_party_bill as a user. Returns 'ok', or the SQLSTATE and message.
create function public.pl_bill(p_uid uuid, p_id uuid, p_party uuid, p_paise bigint,
                               p_on date default current_date - 1, p_note text default null,
                               p_reverses uuid default null,
                               p_site uuid default '51000000-0000-0000-0000-000000000001')
returns text language plpgsql as $$
begin
  perform test_as(p_uid);
  perform public.apply_party_bill(p_id, p_site, p_party, p_on, p_paise, p_note, p_reverses);
  execute 'reset role';
  return 'ok';
exception when others then
  execute 'reset role';
  return sqlstate || ': ' || sqlerrm;
end $$;

-- One record through sync_push as a user: 'verdict / reason'.
create function public.pl_push(p_uid uuid, p_entity text, p_id uuid, p_payload jsonb) returns text language plpgsql as $$
declare r jsonb;
begin
  perform test_as(p_uid);
  r := public.sync_push(jsonb_build_object('version', 1, 'device_id', 'd1', 'records',
         jsonb_build_array(jsonb_build_object('entity', p_entity, 'record_id', p_id, 'payload', p_payload))));
  execute 'reset role';
  return (r -> 'results' -> 0 ->> 'verdict') || ' / ' || coalesce(r -> 'results' -> 0 ->> 'reason', '');
end $$;

-- --------------------------------------------------------------- structure

do $$ begin
  perform test_assert(
    (select relrowsecurity from pg_class where oid = 'public.parties'::regclass)
    and (select relrowsecurity from pg_class where oid = 'public.party_entries'::regclass),
    'RLS is enabled on parties and party_entries');
  perform test_assert(
    not has_table_privilege('authenticated', 'public.parties', 'INSERT')
    and not has_table_privilege('authenticated', 'public.parties', 'UPDATE')
    and not has_table_privilege('authenticated', 'public.parties', 'DELETE')
    and not has_table_privilege('authenticated', 'public.parties', 'TRUNCATE')
    and not has_table_privilege('authenticated', 'public.party_entries', 'INSERT')
    and not has_table_privilege('authenticated', 'public.party_entries', 'UPDATE')
    and not has_table_privilege('authenticated', 'public.party_entries', 'DELETE')
    and not has_table_privilege('authenticated', 'public.party_entries', 'TRUNCATE'),
    'no client may insert, update, delete or truncate either table');
  perform test_assert(
    (select reloptions @> array['security_invoker=true'] from pg_class where oid = 'public.party_balances'::regclass),
    'the balances view is security_invoker');
  perform test_assert(
    (select bool_and(reloptions @> array['security_invoker=true']) from pg_class
      where oid in ('public.party_directory'::regclass, 'public.party_ledger_lines'::regclass)),
    'the phone views are security_invoker');
  perform test_assert(
    (select bool_and(has_table_privilege('authenticated', v, 'SELECT')
                     and not has_table_privilege('authenticated', v, 'INSERT, UPDATE, DELETE')
                     and not has_table_privilege('anon', v, 'SELECT'))
       from unnest(array['public.party_directory', 'public.party_ledger_lines']) v),
    'the phone views are read-only and closed to anon');
  perform test_assert(
    (select count(*) from pg_trigger where tgrelid = 'public.parties'::regclass
        and tgname = 'parties_audit' and not tgisinternal) = 1
    and (select count(*) from pg_trigger where tgrelid = 'public.party_entries'::regclass
        and tgname = 'party_entries_audit' and not tgisinternal) = 1,
    'write_audit() is attached to both tables');
  perform test_assert(
    (select prosecdef and proconfig @> array['search_path=public'] from pg_proc
      where oid = 'public.apply_party(uuid, uuid, text)'::regprocedure)
    and (select prosecdef and proconfig @> array['search_path=public'] from pg_proc
      where oid = 'public.apply_party_bill(uuid, uuid, uuid, date, bigint, text, uuid)'::regprocedure),
    'both writers are security definer with search_path = public');
  perform test_assert(
    (select not prosecdef and proconfig @> array['search_path=public'] from pg_proc
      where oid = 'public.sync_parties(uuid, jsonb)'::regprocedure)
    and (select not prosecdef and proconfig @> array['search_path=public'] from pg_proc
      where oid = 'public.sync_party_entries(uuid, jsonb)'::regprocedure),
    'the sync handlers are security invoker with search_path = public');
  perform test_assert(
    not has_function_privilege('anon', 'public.apply_party(uuid, uuid, text)', 'execute')
    and not has_function_privilege('anon', 'public.apply_party_bill(uuid, uuid, uuid, date, bigint, text, uuid)', 'execute'),
    'anon cannot execute either writer');
end $$;

-- --------------------------------------------------------------- parties

do $$
declare
  r text; n bigint;
  own uuid := 'a0000000-0000-0000-0000-00000000000a';
  sup uuid := 'b0000000-0000-0000-0000-00000000000b';
  pm  uuid := 'c0000000-0000-0000-0000-00000000000c';
  acc uuid := 'd0000000-0000-0000-0000-00000000000d';
  eve uuid := 'e0000000-0000-0000-0000-00000000000e';
  oth uuid := 'f0000000-0000-0000-0000-00000000000f';
begin
  r := public.pl_party(own, 'd1000000-0000-0000-0000-000000000001', 'Sharma Traders');
  perform test_assert(r = 'ok', 'the owner adds a party: ' || r);
  perform test_assert((select org_id from public.parties where id = 'd1000000-0000-0000-0000-000000000001')
                      = 'aaaaaaaa-0000-0000-0000-000000000001', 'the party takes the site''s organisation');
  r := public.pl_party(sup, 'd1000000-0000-0000-0000-000000000002', 'Gupta Cement');
  perform test_assert(r = 'ok', 'the supervisor of the site adds a party: ' || r);
  r := public.pl_party(acc, 'd1000000-0000-0000-0000-000000000003', 'Patel Steel');
  perform test_assert(r = 'ok', 'an accountant of the site adds a party: ' || r);

  r := public.pl_party(pm, 'd1000000-0000-0000-0000-000000000004', 'Pm Party');
  perform test_assert(r like '42501:%', 'a project manager cannot add a party: ' || r);
  r := public.pl_party(oth, 'd1000000-0000-0000-0000-000000000004', 'Frank Party');
  perform test_assert(r like '42501:%', 'a supervisor of another site cannot add one from this site: ' || r);
  r := public.pl_party(eve, 'd1000000-0000-0000-0000-000000000004', 'Eve Party');
  perform test_assert(r like '42501:%', 'another organisation''s owner cannot add one here: ' || r);
  perform test_assert(not exists (select 1 from public.parties where id = 'd1000000-0000-0000-0000-000000000004'),
    'a refused party writes nothing');

  r := public.pl_party(own, 'd1000000-0000-0000-0000-000000000005', '   ');
  perform test_assert(r like '22023:%', 'a blank name is refused: ' || r);
  r := public.pl_party(own, 'd1000000-0000-0000-0000-000000000005', repeat('x', 101));
  perform test_assert(r like '23514:%', 'a name over 100 characters is refused: ' || r);
  r := public.pl_party(own, 'd1000000-0000-0000-0000-000000000005', '  Spaced Name  ');
  perform test_assert(r = 'ok' and (select name from public.parties where id = 'd1000000-0000-0000-0000-000000000005') = 'Spaced Name',
    'a name is trimmed: ' || r);

  -- The same name in the same organisation, whatever its case, is a conflict.
  r := public.pl_party(own, 'd1000000-0000-0000-0000-000000000006', 'SHARMA traders');
  perform test_assert(r like '23505:%', 'a duplicate name is a conflict: ' || r);
  -- A replay is answered; the same id with another name, or from another user, is not.
  r := public.pl_party(own, 'd1000000-0000-0000-0000-000000000001', 'Sharma Traders');
  perform test_assert(r = 'ok', 'a replay is answered: ' || r);
  r := public.pl_party(own, 'd1000000-0000-0000-0000-000000000001', 'Sharma Trading');
  perform test_assert(r like '23505:%', 'the same id with another name is a conflict: ' || r);
  r := public.pl_party(own, 'd1000000-0000-0000-0000-000000000002', 'Gupta Cement');
  perform test_assert(r like '23505:%', 'another user''s id is not a replay: ' || r);
  -- Another organisation may use the same name.
  r := public.pl_party(eve, 'd1000000-0000-0000-0000-0000000000e1', 'Sharma Traders',
                       '51000000-0000-0000-0000-0000000000b1');
  perform test_assert(r = 'ok', 'the same name in another organisation is fine: ' || r);

  -- Reads: everyone in the organisation sees its parties, nobody sees another's.
  perform test_as(sup);
  select count(*) into n from public.parties;
  execute 'reset role';
  perform test_assert(n = 4, 'the supervisor reads the organisation''s four parties: ' || n);
  perform test_as(pm);
  select count(*) into n from public.parties;
  execute 'reset role';
  perform test_assert(n = 4, 'a project manager reads the party list too: ' || n);
  perform test_as(eve);
  select count(*) into n from public.parties;
  execute 'reset role';
  perform test_assert(n = 1, 'another organisation reads only its own party: ' || n);
end $$;

-- A party is append-only, even for the table owner.
do $$
declare blocked boolean := false;
begin
  begin
    update public.parties set name = 'Renamed' where id = 'd1000000-0000-0000-0000-000000000001';
  exception when insufficient_privilege then blocked := true;
  end;
  perform test_assert(blocked, 'a party cannot be renamed');
  blocked := false;
  begin
    delete from public.parties where id = 'd1000000-0000-0000-0000-000000000001';
  exception when insufficient_privilege then blocked := true;
  end;
  perform test_assert(blocked, 'a party cannot be deleted');
end $$;

-- ------------------------------------------------------------------ bills

do $$
declare
  r text; n bigint;
  own uuid := 'a0000000-0000-0000-0000-00000000000a';
  sup uuid := 'b0000000-0000-0000-0000-00000000000b';
  pm  uuid := 'c0000000-0000-0000-0000-00000000000c';
  acc uuid := 'd0000000-0000-0000-0000-00000000000d';
  eve uuid := 'e0000000-0000-0000-0000-00000000000e';
  oth uuid := 'f0000000-0000-0000-0000-00000000000f';
  sharma uuid := 'd1000000-0000-0000-0000-000000000001';
  gupta  uuid := 'd1000000-0000-0000-0000-000000000002';
  evep   uuid := 'd1000000-0000-0000-0000-0000000000e1';
begin
  r := public.pl_bill(own, 'e1000000-0000-0000-0000-000000000001', sharma, 500000, current_date - 1, 'Cement 100 bags');
  perform test_assert(r = 'ok', 'the owner records a bill: ' || r);
  perform test_assert((select kind from public.party_entries where id = 'e1000000-0000-0000-0000-000000000001') = 'bill',
    'it is a bill');
  r := public.pl_bill(sup, 'e1000000-0000-0000-0000-000000000002', sharma, 250000);
  perform test_assert(r = 'ok', 'the supervisor of the site records a bill: ' || r);
  r := public.pl_bill(acc, 'e1000000-0000-0000-0000-000000000003', gupta, 100000);
  perform test_assert(r = 'ok', 'an accountant of the site records a bill: ' || r);

  r := public.pl_bill(pm, 'e1000000-0000-0000-0000-000000000004', sharma, 1000);
  perform test_assert(r like '42501:%', 'a project manager cannot record a bill: ' || r);
  r := public.pl_bill(oth, 'e1000000-0000-0000-0000-000000000004', sharma, 1000);
  perform test_assert(r like '42501:%', 'a supervisor of another site cannot: ' || r);
  r := public.pl_bill(eve, 'e1000000-0000-0000-0000-000000000004', evep, 1000);
  perform test_assert(r like '42501:%', 'another organisation''s owner cannot: ' || r);
  perform test_assert(not exists (select 1 from public.party_entries where id = 'e1000000-0000-0000-0000-000000000004'),
    'a refused bill writes nothing');

  -- The party must be this organisation's, and known.
  r := public.pl_bill(own, 'e1000000-0000-0000-0000-000000000005', evep, 1000);
  perform test_assert(r like '23503:%', 'another organisation''s party is refused: ' || r);
  r := public.pl_bill(own, 'e1000000-0000-0000-0000-000000000005', 'd1000000-0000-0000-0000-0000000000ff', 1000);
  perform test_assert(r like '23503:%', 'an unknown party is refused: ' || r);

  -- Amounts, dates and notes.
  r := public.pl_bill(own, 'e1000000-0000-0000-0000-000000000006', sharma, 0);
  perform test_assert(r like '23514:%', 'a zero amount is refused: ' || r);
  r := public.pl_bill(own, 'e1000000-0000-0000-0000-000000000006', sharma, 1000000001);
  perform test_assert(r like '23514:%', 'more than one crore rupees is refused: ' || r);
  r := public.pl_bill(own, 'e1000000-0000-0000-0000-000000000007', sharma, 1000000000);
  perform test_assert(r = 'ok', 'exactly one crore rupees is accepted: ' || r);
  r := public.pl_bill(own, 'e1000000-0000-0000-0000-000000000008', sharma, 1000, current_date + 5);
  perform test_assert(r like '22023:%', 'a date in the future is refused: ' || r);
  r := public.pl_bill(own, 'e1000000-0000-0000-0000-000000000008', sharma, 1000, current_date - 1, repeat('n', 501));
  perform test_assert(r like '23514:%', 'a note over 500 characters is refused: ' || r);
  r := public.pl_bill(own, 'e1000000-0000-0000-0000-000000000009', sharma, 1000, current_date - 1, '   ');
  perform test_assert(r = 'ok' and (select note from public.party_entries where id = 'e1000000-0000-0000-0000-000000000009') is null,
    'a blank note is stored as none: ' || r);

  -- Replay and conflict.
  r := public.pl_bill(own, 'e1000000-0000-0000-0000-000000000001', sharma, 500000, current_date - 1, 'Cement 100 bags');
  perform test_assert(r = 'ok', 'a replay is answered: ' || r);
  r := public.pl_bill(own, 'e1000000-0000-0000-0000-000000000001', sharma, 500001, current_date - 1, 'Cement 100 bags');
  perform test_assert(r like '23505:%', 'the same id with another amount is a conflict: ' || r);
  r := public.pl_bill(own, 'e1000000-0000-0000-0000-000000000002', sharma, 250000);
  perform test_assert(r like '23505:%', 'another user''s id is not a replay: ' || r);

  select count(*) into n from public.party_entries;
  perform test_assert(n = 5, 'only the accepted bills are held: ' || n);
end $$;

-- ------------------------------------------------------- the truncate guard
-- A client has no truncate grant, so this checks the guard itself: both triggers exist, and
-- the function behind them refuses a truncate (tried on a temp table that shares the function).

do $$
declare r text;
begin
  perform test_assert(
    (select count(*) from pg_trigger
      where tgname in ('parties_block_truncate', 'party_entries_block_truncate')
        and tgrelid in ('public.parties'::regclass, 'public.party_entries'::regclass)
        and tgtype & 2 <> 0 and tgtype & 32 <> 0 and not tgisinternal) = 2,
    'both tables have a before-truncate guard trigger');
  create temp table pl_guard (id int);
  create trigger pl_guard_truncate before truncate on pl_guard
    for each statement execute function public.block_party_mutation();
  begin
    truncate pl_guard;
    r := 'truncated';
  exception when others then r := sqlstate;
  end;
  perform test_assert(r = '42501', 'the guard function refuses a truncate: ' || r);
end $$;

-- ------------------------------------------------------------- reversals

do $$
declare
  r text;
  own uuid := 'a0000000-0000-0000-0000-00000000000a';
  sup uuid := 'b0000000-0000-0000-0000-00000000000b';
  sharma uuid := 'd1000000-0000-0000-0000-000000000001';
  gupta  uuid := 'd1000000-0000-0000-0000-000000000002';
  t uuid := 'e1000000-0000-0000-0000-000000000020';
begin
  r := public.pl_bill(own, t, sharma, 30000);
  perform test_assert(r = 'ok', 'a bill to cancel: ' || r);

  r := public.pl_bill(own, 'e1000000-0000-0000-0000-000000000021', sharma, 29999, current_date - 1, null, t);
  perform test_assert(r like '23514:%', 'a reversal with another amount is refused: ' || r);
  r := public.pl_bill(own, 'e1000000-0000-0000-0000-000000000021', gupta, 30000, current_date - 1, null, t);
  perform test_assert(r like '23514:%', 'a reversal for another party is refused: ' || r);
  r := public.pl_bill(own, 'e1000000-0000-0000-0000-000000000021', sharma, 30000, current_date - 2, null, t);
  perform test_assert(r like '23514:%', 'a reversal on another day is refused: ' || r);
  r := public.pl_bill(own, 'e1000000-0000-0000-0000-000000000021', sharma, 30000, current_date - 1, null,
                      'e1000000-0000-0000-0000-0000000000ee');
  perform test_assert(r like '23514:%', 'a reversal of an entry that does not exist is refused: ' || r);

  -- An entry of another site cannot be cancelled from this one.
  r := public.pl_bill(own, 'e1000000-0000-0000-0000-000000000022', sharma, 7000, current_date - 1, null, null,
                      '51000000-0000-0000-0000-000000000002');
  perform test_assert(r = 'ok', 'a bill at site 2: ' || r);
  r := public.pl_bill(own, 'e1000000-0000-0000-0000-000000000023', sharma, 7000, current_date - 1, null,
                      'e1000000-0000-0000-0000-000000000022');
  perform test_assert(r like '23514:%', 'a reversal naming another site''s entry is refused: ' || r);

  -- Who may cancel: the recorder, or the office. t was recorded by the owner.
  r := public.pl_bill(sup, 'e1000000-0000-0000-0000-000000000024', sharma, 30000, current_date - 1, null, t);
  perform test_assert(r like '42501:%', 'a supervisor cannot cancel a bill the office recorded: ' || r);
  perform test_assert(not exists (select 1 from public.party_entries where id = 'e1000000-0000-0000-0000-000000000024'),
    'and nothing is written');
  r := public.pl_bill(sup, 'e1000000-0000-0000-0000-000000000027', sharma, 4000);
  perform test_assert(r = 'ok', 'the supervisor records a bill: ' || r);
  insert into auth.users (id, email) values ('a2000000-0000-0000-0000-0000000000a2', 'gina@x');
  insert into public.memberships (org_id, user_id, role) values
    ('aaaaaaaa-0000-0000-0000-000000000001', 'a2000000-0000-0000-0000-0000000000a2', 'supervisor');
  insert into public.site_assignments (org_id, site_id, user_id, assigned_by) values
    ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001',
     'a2000000-0000-0000-0000-0000000000a2', 'a0000000-0000-0000-0000-00000000000a');
  r := public.pl_bill('a2000000-0000-0000-0000-0000000000a2', 'e1000000-0000-0000-0000-000000000028', sharma, 4000,
                      current_date - 1, null, 'e1000000-0000-0000-0000-000000000027');
  perform test_assert(r like '42501:%', 'a second supervisor of the site cannot cancel it: ' || r);
  r := public.pl_bill(sup, 'e1000000-0000-0000-0000-000000000029', sharma, 4000, current_date - 1, null,
                      'e1000000-0000-0000-0000-000000000027');
  perform test_assert(r = 'ok', 'the supervisor who recorded it cancels it: ' || r);
  r := public.pl_bill('d0000000-0000-0000-0000-00000000000d', 'e1000000-0000-0000-0000-000000000024', sharma, 30000,
                      current_date - 1, null, t);
  perform test_assert(r = 'ok', 'an accountant of the site cancels the office bill: ' || r);
  perform test_assert((select reverses_id from public.party_entries where id = 'e1000000-0000-0000-0000-000000000024') = t,
    'the reversal row points at the bill');
  perform test_assert(exists (select 1 from public.party_entries where id = t), 'the cancelled bill is still there');

  r := public.pl_bill(own, 'e1000000-0000-0000-0000-000000000025', sharma, 30000, current_date - 1, null, t);
  perform test_assert(r like '23505:%', 'a second reversal of the same bill is refused: ' || r);
  r := public.pl_bill(own, 'e1000000-0000-0000-0000-000000000026', sharma, 30000, current_date - 1, null,
                      'e1000000-0000-0000-0000-000000000024');
  perform test_assert(r like '23514:%', 'a reversal cannot itself be reversed: ' || r);
end $$;

-- A bill is append-only, even for the table owner.
do $$
declare blocked boolean := false;
begin
  begin
    update public.party_entries set amount_paise = 1 where id = 'e1000000-0000-0000-0000-000000000001';
  exception when insufficient_privilege then blocked := true;
  end;
  perform test_assert(blocked, 'a bill cannot be edited');
  blocked := false;
  begin
    delete from public.party_entries where id = 'e1000000-0000-0000-0000-000000000001';
  exception when insufficient_privilege then blocked := true;
  end;
  perform test_assert(blocked, 'a bill cannot be deleted');
end $$;

-- ---------------------------------------------------------- an archived site

do $$
declare r text; a uuid := 'a0000000-0000-0000-0000-00000000000a';
begin
  perform test_as(a);
  perform public.archive_site('51000000-0000-0000-0000-000000000002');
  execute 'reset role';
  r := public.pl_bill(a, 'e1000000-0000-0000-0000-000000000030', 'd1000000-0000-0000-0000-000000000001', 100,
                      current_date - 1, null, null, '51000000-0000-0000-0000-000000000002');
  perform test_assert(r like '55000:%', 'the owner cannot record a bill at an archived site: ' || r);
  r := public.pl_bill('f0000000-0000-0000-0000-00000000000f', 'e1000000-0000-0000-0000-000000000031',
                      'd1000000-0000-0000-0000-000000000001', 100, current_date - 1, null, null,
                      '51000000-0000-0000-0000-000000000002');
  perform test_assert(r like '42501:%', 'the supervisor of an archived site is refused: ' || r);
end $$;

-- --------------------------------------------------------------- balances

do $$
declare t record; n bigint;
  s1 uuid := '51000000-0000-0000-0000-000000000001';
  sharma uuid := 'd1000000-0000-0000-0000-000000000001';
  gupta  uuid := 'd1000000-0000-0000-0000-000000000002';
begin
  -- Sharma at site 1: 500000 + 250000 + 1000000000 + 1000 (blank note) + 30000 cancelled to 0.
  perform test_as('a0000000-0000-0000-0000-00000000000a');
  select * into t from public.party_balances where site_id = s1 and party_id = sharma;
  execute 'reset role';
  perform test_assert(t.credit_paise = 1000751000, 'credit is the bills, a cancelled bill netted out: ' || t.credit_paise);
  perform test_assert(t.debit_paise = 0, 'no payments yet: ' || t.debit_paise);
  perform test_assert(t.balance_paise = 1000751000, 'the balance is credit less debit: ' || t.balance_paise);

  perform test_as('a0000000-0000-0000-0000-00000000000a');
  select * into t from public.party_balances where site_id = s1 and party_id = gupta;
  execute 'reset role';
  perform test_assert(t.credit_paise = 100000, 'another party has its own row: ' || t.credit_paise);

  perform test_as('b0000000-0000-0000-0000-00000000000b');
  select count(*) into n from public.party_balances where site_id = s1;
  execute 'reset role';
  perform test_assert(n = 2, 'the supervisor of the site reads its balances: ' || n);
  perform test_as('b0000000-0000-0000-0000-00000000000b');
  select count(*) into n from public.party_balances where site_id = '51000000-0000-0000-0000-000000000002';
  execute 'reset role';
  perform test_assert(n = 0, 'the supervisor reads nothing of another site');
  perform test_as('f0000000-0000-0000-0000-00000000000f');
  select count(*) into n from public.party_balances where site_id = s1;
  execute 'reset role';
  perform test_assert(n = 0, 'a supervisor of another site reads none of its balances');
  perform test_as('c0000000-0000-0000-0000-00000000000c');
  select count(*) into n from public.party_balances;
  execute 'reset role';
  perform test_assert(n = 0, 'a project manager reads no balances');
  perform test_as('e0000000-0000-0000-0000-00000000000e');
  select count(*) into n from public.party_balances;
  execute 'reset role';
  perform test_assert(n = 0, 'another organisation reads none of them');
end $$;

-- --------------------------------------------------- the views the phone pulls

do $$
declare c record; names bigint; lines bigint; all_names bigint; all_lines bigint; site1_lines bigint;
begin
  select count(*) into all_names from public.parties where org_id = 'aaaaaaaa-0000-0000-0000-000000000001';
  select count(*) into all_lines from public.party_entries where org_id = 'aaaaaaaa-0000-0000-0000-000000000001';
  select count(*) into site1_lines from public.party_entries where site_id = '51000000-0000-0000-0000-000000000001';
  -- owner, supervisor of site 1, project manager, owner of another organisation
  for c in select * from (values
      ('a0000000-0000-0000-0000-00000000000a'::uuid, all_names, all_lines),
      ('b0000000-0000-0000-0000-00000000000b'::uuid, all_names, site1_lines),
      ('c0000000-0000-0000-0000-00000000000c'::uuid, all_names, 0::bigint),
      ('e0000000-0000-0000-0000-00000000000e'::uuid, 0::bigint, 0::bigint)
    ) as t(uid, want_names, want_lines)
  loop
    perform test_as(c.uid);
    select count(*) into names from public.party_directory
      where org_id = 'aaaaaaaa-0000-0000-0000-000000000001';
    select count(*) into lines from public.party_ledger_lines
      where org_id = 'aaaaaaaa-0000-0000-0000-000000000001';
    execute 'reset role';
    perform test_assert(names = c.want_names and lines = c.want_lines,
      format('%s reads %s names and %s lines through the views', c.uid, names, lines));
  end loop;
end $$;

-- ------------------------------------------------------------ through sync_push

do $$
declare
  r text;
  own uuid := 'a0000000-0000-0000-0000-00000000000a';
  sup uuid := 'b0000000-0000-0000-0000-00000000000b';
  oth uuid := 'f0000000-0000-0000-0000-00000000000f';
  s1 text := '51000000-0000-0000-0000-000000000001';
  p jsonb;
begin
  r := public.pl_push(sup, 'parties', 'd1000000-0000-0000-0000-0000000000a1',
                      jsonb_build_object('site_id', s1, 'name', 'Via Sync Ltd'));
  perform test_assert(r = 'accepted / ', 'a party is accepted through sync_push: ' || r);
  r := public.pl_push(sup, 'parties', 'd1000000-0000-0000-0000-0000000000a1',
                      jsonb_build_object('site_id', s1, 'name', 'Via Sync Ltd'));
  perform test_assert(r = 'accepted / ', 'its replay is accepted too: ' || r);
  r := public.pl_push(sup, 'parties', 'd1000000-0000-0000-0000-0000000000a2',
                      jsonb_build_object('site_id', s1, 'name', 'via sync ltd'));
  perform test_assert(r = 'conflict / duplicate', 'a duplicate name is a conflict: ' || r);
  r := public.pl_push(oth, 'parties', 'd1000000-0000-0000-0000-0000000000a3',
                      jsonb_build_object('site_id', s1, 'name', 'Frank Sync'));
  perform test_assert(r = 'rejected / permission_denied', 'a supervisor of another site is refused: ' || r);
  r := public.pl_push(sup, 'parties', 'd1000000-0000-0000-0000-0000000000a4', jsonb_build_object('site_id', s1));
  perform test_assert(r = 'rejected / invalid_input', 'a missing name is rejected: ' || r);

  p := jsonb_build_object('site_id', s1, 'party_id', 'd1000000-0000-0000-0000-0000000000a1',
                          'entry_date', (current_date - 1)::text, 'amount_paise', 12000, 'note', 'Sand');
  r := public.pl_push(sup, 'party_entries', 'e1000000-0000-0000-0000-0000000000a1', p);
  perform test_assert(r = 'accepted / ', 'a bill is accepted through sync_push: ' || r);
  perform test_assert((select recorded_by from public.party_entries where id = 'e1000000-0000-0000-0000-0000000000a1') = sup,
    'it is recorded by the caller');
  r := public.pl_push(sup, 'party_entries', 'e1000000-0000-0000-0000-0000000000a2',
                      p || '{"party_id": "d1000000-0000-0000-0000-0000000000ff"}');
  perform test_assert(r = 'retryable_error / missing_parent', 'a bill for a party not held yet is retried: ' || r);
  r := public.pl_push(sup, 'party_entries', 'e1000000-0000-0000-0000-0000000000a3', p || '{"amount_paise": "12000"}');
  perform test_assert(r = 'rejected / invalid_input', 'an amount sent as text is rejected: ' || r);
  r := public.pl_push(sup, 'party_entries', 'e1000000-0000-0000-0000-0000000000a4', p || '{"entry_date": "yesterday"}');
  perform test_assert(r = 'rejected / invalid_input', 'a date that is not YYYY-MM-DD is rejected: ' || r);
  r := public.pl_push(sup, 'party_entries', 'e1000000-0000-0000-0000-0000000000a5', p || '{"amount_paise": 0}');
  perform test_assert(r = 'rejected / invalid_input', 'a zero amount is rejected: ' || r);
  r := public.pl_push(oth, 'party_entries', 'e1000000-0000-0000-0000-0000000000a6', p);
  perform test_assert(r = 'rejected / permission_denied', 'a supervisor of another site is refused: ' || r);
  r := public.pl_push(sup, 'party_entries', 'e1000000-0000-0000-0000-0000000000a7',
                      p || '{"reverses_id": "e1000000-0000-0000-0000-0000000000a1"}');
  perform test_assert(r = 'accepted / ', 'a reversal is accepted: ' || r);
  r := public.pl_push(sup, 'party_entries', 'e1000000-0000-0000-0000-0000000000a8',
                      p || '{"reverses_id": "e1000000-0000-0000-0000-0000000000a1"}');
  perform test_assert(r = 'conflict / duplicate', 'a second reversal is a conflict: ' || r);
  r := public.pl_push(sup, 'party_entry', 'e1000000-0000-0000-0000-0000000000a9', p);
  perform test_assert(r = 'rejected / unknown_entity', 'a misspelt entity is still unknown: ' || r);
end $$;

-- --------------------------------------------------------- the back-date limit

do $$
declare r text;
  a uuid := 'a0000000-0000-0000-0000-00000000000a';
  sup uuid := 'b0000000-0000-0000-0000-00000000000b';
  sharma uuid := 'd1000000-0000-0000-0000-000000000001';
  today date := (now() at time zone 'Asia/Kolkata')::date;
  bill jsonb;
begin
  perform test_as(a);
  perform public.set_backdate_limit('51000000-0000-0000-0000-000000000001', sup, 0);
  execute 'reset role';
  bill := jsonb_build_object('site_id', '51000000-0000-0000-0000-000000000001', 'party_id', sharma,
                             'entry_date', today - 1, 'amount_paise', 700);

  r := public.pl_bill(sup, 'e1000000-0000-0000-0000-000000000040', sharma, 700, today - 1);
  perform test_assert(r like 'PS410:%', 'limit 0: a bill dated yesterday is refused: ' || r);
  r := public.pl_bill(sup, 'e1000000-0000-0000-0000-000000000041', sharma, 700, today);
  perform test_assert(r = 'ok', 'limit 0: a bill dated today is recorded: ' || r);
  r := public.pl_bill(a, 'e1000000-0000-0000-0000-000000000042', sharma, 700, today - 1);
  perform test_assert(r = 'ok', 'the owner has no limit: ' || r);
  r := public.pl_push(sup, 'party_entries', 'e1000000-0000-0000-0000-000000000043', bill);
  perform test_assert(r = 'rejected / outside_edit_window', 'through sync_push the bill is rejected: ' || r);
  r := public.pl_push(sup, 'party_entries', 'e1000000-0000-0000-0000-000000000044',
                      bill || jsonb_build_object('saved_on', today - 1));
  perform test_assert(r like 'accepted%', 'a bill saved on the phone yesterday is accepted: ' || r);
end $$;

rollback;
