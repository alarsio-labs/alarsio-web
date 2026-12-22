-- Party ledger, part 1: parties and the bills they send (ADR-085, money control).
-- Owner: Nikhil. Plan: docs/prompts/nikhil-party-ledger.md.
--
-- A party is a supplier or any other person the business owes money. A bill is money
-- owed to a party: a credit. A payment, a debit, comes in a later migration with payment
-- requests, because a payment must also write a cash entry. Until then the ledger holds
-- bills only, and the balance is what is owed.
--
--   1. parties: one row per party, per organisation. Name unique ignoring case.
--   2. party_entries: the ledger, append-only. A mistake is cancelled by a reversal row
--      that repeats the site, party, day, kind and amount (rule 5), like cash_entries.
--   3. apply_party() and apply_party_bill(): the only writers. The phone reaches them
--      through sync_parties and sync_party_entries. A bill is cancelled by the person who
--      recorded it or by the office (owner, accountant of the site), not by another supervisor.
--   4. party_balances: credit, debit and balance per party and site, net of reversals.
--   5. party_directory and party_ledger_lines: what the phone pulls.
--
-- Photos are not here. A bill's photo goes in its own bucket in a later migration.
--
-- sync_push below is 20261222120000 with two more entities, and purge_closed_tenant is
-- 20261206090000 with the two new tables, so a closed tenant still purges.

-- ------------------------------------------------------------- 1. parties
create table public.parties (
  -- Made on the phone, so a replayed push lands on the same row.
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations (id) on delete restrict,
  name       text not null check (name = btrim(name) and char_length(name) between 1 and 100),
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),

  -- Target for the composite foreign key that keeps a ledger row in the party's organisation.
  constraint parties_id_org_unique unique (id, org_id)
);

create unique index parties_org_name_unique on public.parties (org_id, lower(name));

-- ------------------------------------------------------- 2. party_entries
create table public.party_entries (
  -- Made on the phone, so a replayed push lands on the same row.
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null,
  site_id      uuid not null,
  party_id     uuid not null,

  entry_date   date not null,
  -- A bill is a credit (owed to the party); a payment is a debit.
  kind         text not null check (kind in ('bill', 'payment')),
  -- Whole paise, never a float. At most 1 crore rupees in one entry.
  amount_paise bigint not null check (amount_paise > 0 and amount_paise <= 1000000000),
  note         text check (note is null or (note = btrim(note) and char_length(note) between 1 and 500)),
  -- Null for an entry; the entry it cancels for a reversal.
  reverses_id  uuid,

  recorded_by  uuid not null references auth.users (id),
  created_at   timestamptz not null default now(),

  constraint party_entries_site_fk foreign key (site_id, org_id)
    references public.sites (id, org_id) on delete restrict,
  constraint party_entries_party_fk foreign key (party_id, org_id)
    references public.parties (id, org_id) on delete restrict,

  -- A reversal repeats the site, party, day, kind and amount of the entry it cancels, so the
  -- balances net out exactly.
  constraint party_entries_row_key unique (id, site_id, party_id, entry_date, kind, amount_paise),
  constraint party_entries_reverses_fk
    foreign key (reverses_id, site_id, party_id, entry_date, kind, amount_paise)
    references public.party_entries (id, site_id, party_id, entry_date, kind, amount_paise)
    on delete restrict,
  -- An entry is cancelled once.
  constraint party_entries_reverses_once unique (reverses_id)
);

create index party_entries_site_idx on public.party_entries (site_id, entry_date);
create index party_entries_party_idx on public.party_entries (party_id, entry_date);

-- ---------------------------------------------------------- append-only
-- Refused even for the table owner. Only the tenant purge may delete, as for cash_entries.

create function public.block_party_mutation()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE' and auth.uid() is null then
    if public.tenant_retention_delete_allowed(old.org_id, 'purge') then return old; end if;
  end if;
  raise exception '% is append-only: % is not allowed', tg_table_name, tg_op
    using errcode = '42501';
end;
$$;

revoke all on function public.block_party_mutation() from public, anon, authenticated;

create trigger parties_block_mutation
  before update or delete on public.parties
  for each row execute function public.block_party_mutation();
create trigger parties_block_truncate
  before truncate on public.parties
  for each statement execute function public.block_party_mutation();

create trigger party_entries_block_mutation
  before update or delete on public.party_entries
  for each row execute function public.block_party_mutation();
create trigger party_entries_block_truncate
  before truncate on public.party_entries
  for each statement execute function public.block_party_mutation();

-- ------------------------------------------------------------------- RLS
alter table public.parties enable row level security;
alter table public.party_entries enable row level security;

-- No client may write: there is no insert, update or delete grant, so apply_party() and
-- apply_party_bill() are the only way in.
revoke all on public.parties from public, anon, authenticated;
revoke all on public.party_entries from public, anon, authenticated;
grant select on public.parties to authenticated;
grant select on public.party_entries to authenticated;

-- A party's name is known to everyone in the organisation: a supervisor picks it from a list.
create policy parties_select on public.parties
  for select to authenticated
  using (public.is_org_member(org_id));

-- The money follows site access, like the cash book: the owner, an accountant assigned to the
-- site, and the supervisor of the site. A project manager sees none.
create policy party_entries_select on public.party_entries
  for select to authenticated
  using ((public.can_view_wages(org_id) and public.has_site_access(site_id))
         or public.can_record_on_site(site_id));

create trigger parties_audit
  after insert or update or delete on public.parties
  for each row execute function public.write_audit();
create trigger party_entries_audit
  after insert or update or delete on public.party_entries
  for each row execute function public.write_audit();

-- -------------------------------------------------------------- apply_party
-- SECURITY DEFINER so it can read the site whatever the caller's access, but it checks the
-- caller itself, as apply_cash_entry does: the site gives the organisation, and the caller
-- must be able to record at that site. A missing site, a foreign one and the wrong role are
-- all the same 42501, so a caller cannot probe for ids.

create function public.apply_party(
  p_id      uuid,
  p_site_id uuid,
  p_name    text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid      uuid := auth.uid();
  v_name     text := nullif(btrim(p_name), '');
  v_org_id   uuid;
  v_existing public.parties%rowtype;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_id is null then
    raise exception 'a party id is required' using errcode = '22023';
  end if;
  if v_name is null then
    raise exception 'a party name is required' using errcode = '22023';
  end if;

  -- A replay of the caller's own record is answered before any permission check, so a phone
  -- that missed the answer still hears "done".
  select * into v_existing from public.parties where id = p_id;
  if found and v_existing.created_by = v_uid and v_existing.name = v_name then
    return;
  end if;

  select d.org_id into v_org_id from public.site_directory d where d.id = p_site_id;
  if v_org_id is null
     or not ((public.can_view_wages(v_org_id) and public.has_site_access(p_site_id))
             or public.can_record_on_site(p_site_id)) then
    raise exception 'not permitted to add a party from this site' using errcode = '42501';
  end if;

  if v_existing.id is not null then
    raise exception 'party % already exists with different content', p_id using errcode = '23505';
  end if;

  -- A name already used in this organisation hits parties_org_name_unique (23505).
  insert into public.parties (id, org_id, name, created_by)
  values (p_id, v_org_id, v_name, v_uid);
end;
$$;

revoke all on function public.apply_party(uuid, uuid, text) from public, anon;
grant execute on function public.apply_party(uuid, uuid, text) to authenticated;

-- ---------------------------------------------------------- apply_party_bill
-- Is this stored row exactly what the caller is sending again?
create function public.party_entry_matches(
  p_row          public.party_entries,
  p_uid          uuid,
  p_site_id      uuid,
  p_party_id     uuid,
  p_entry_date   date,
  p_kind         text,
  p_amount_paise bigint,
  p_note         text,
  p_reverses_id  uuid
)
returns boolean
language sql
immutable
set search_path = public
as $$
  select p_row.recorded_by = p_uid
     and p_row.site_id = p_site_id
     and p_row.party_id = p_party_id
     and p_row.entry_date = p_entry_date
     and p_row.kind = p_kind
     and p_row.amount_paise = p_amount_paise
     and p_row.note is not distinct from p_note
     and p_row.reverses_id is not distinct from p_reverses_id;
$$;

revoke all on function public.party_entry_matches(public.party_entries, uuid, uuid, uuid, date, text, bigint, text, uuid)
  from public, anon, authenticated;

create function public.apply_party_bill(
  p_id           uuid,
  p_site_id      uuid,
  p_party_id     uuid,
  p_entry_date   date,
  p_amount_paise bigint,
  p_note         text default null,
  p_reverses_id  uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid      uuid := auth.uid();
  v_note     text := nullif(btrim(p_note), '');
  v_org_id   uuid;
  v_status   text;
  v_existing public.party_entries%rowtype;
  v_target   public.party_entries%rowtype;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_id is null then
    raise exception 'a party entry id is required' using errcode = '22023';
  end if;

  -- A replay of the caller's own record is answered before any permission check.
  select * into v_existing from public.party_entries where id = p_id;
  if found and public.party_entry_matches(v_existing, v_uid, p_site_id, p_party_id, p_entry_date,
                                          'bill', p_amount_paise, v_note, p_reverses_id) then
    return;
  end if;

  select d.org_id, d.status into v_org_id, v_status
    from public.site_directory d
   where d.id = p_site_id;
  if v_org_id is null
     or not ((public.can_view_wages(v_org_id) and public.has_site_access(p_site_id))
             or public.can_record_on_site(p_site_id)) then
    raise exception 'not permitted to record a bill at this site' using errcode = '42501';
  end if;

  if v_existing.id is not null then
    raise exception 'party entry % already exists with different content', p_id
      using errcode = '23505';
  end if;

  if v_status = 'archived' then
    raise exception 'site % is archived', p_site_id using errcode = '55000';
  end if;

  -- India is ahead of UTC, so the local "today" is at most UTC today + 1.
  if p_entry_date is null or p_entry_date > (now() at time zone 'utc')::date + 1 then
    raise exception 'entry_date is missing or in the future' using errcode = '22023';
  end if;

  -- The party must be this organisation's. A party the server does not hold yet is the same
  -- 23503 as a foreign one: the phone retries, and the party's own record usually arrives first.
  if not exists (select 1 from public.parties where id = p_party_id and org_id = v_org_id) then
    raise exception 'party % is not known here', p_party_id using errcode = '23503';
  end if;

  -- ADR-085 M5: a back-dated bill or reversal is limited per user per site.
  perform public.check_backdate_limit(p_site_id, p_entry_date);

  if p_reverses_id is not null then
    -- A reversal cancels one bill of this site and party for its whole amount, on its day.
    -- It cannot itself be cancelled.
    select * into v_target from public.party_entries where id = p_reverses_id;
    if not found
       or v_target.site_id <> p_site_id
       or v_target.party_id <> p_party_id
       or v_target.kind <> 'bill'
       or v_target.reverses_id is not null
       or v_target.entry_date <> p_entry_date
       or v_target.amount_paise <> p_amount_paise then
      raise exception 'party entry % cannot be reversed this way', p_reverses_id
        using errcode = '23514';
    end if;
    -- A supervisor cancels only a bill they recorded. The office (owner, or an accountant of the
    -- site) cancels any bill of the site. Otherwise a supervisor could hide a debt the office booked.
    if v_target.recorded_by <> v_uid
       and not (public.can_view_wages(v_org_id) and public.has_site_access(p_site_id)) then
      raise exception 'only the person who recorded a bill, or the office, can cancel it'
        using errcode = '42501';
    end if;
  end if;

  -- A second reversal of the same entry hits party_entries_reverses_once (23505).
  insert into public.party_entries
    (id, org_id, site_id, party_id, entry_date, kind, amount_paise, note, reverses_id, recorded_by)
  values
    (p_id, v_org_id, p_site_id, p_party_id, p_entry_date, 'bill', p_amount_paise, v_note, p_reverses_id, v_uid)
  on conflict (id) do nothing;

  if found then
    return;
  end if;

  -- Lost a race with the same id: a replay if it matches, a conflict if not.
  select * into v_existing from public.party_entries where id = p_id;
  if not public.party_entry_matches(v_existing, v_uid, p_site_id, p_party_id, p_entry_date,
                                    'bill', p_amount_paise, v_note, p_reverses_id) then
    raise exception 'party entry % already exists with different content', p_id
      using errcode = '23505';
  end if;
end;
$$;

revoke all on function public.apply_party_bill(uuid, uuid, uuid, date, bigint, text, uuid) from public, anon;
grant execute on function public.apply_party_bill(uuid, uuid, uuid, date, bigint, text, uuid) to authenticated;

-- ----------------------------------------------------------------- view
-- Per party and site: what is owed (bills), what was paid (payments) and the balance, each net
-- of reversals. security_invoker, so it reads with the caller's RLS: the owner every site, an
-- accountant or supervisor their assigned sites, a project manager none. The balance is
-- credit - debit and is never stored.

create view public.party_balances
with (security_invoker = true) as
with totals as (
  select e.org_id,
         e.site_id,
         e.party_id,
         sum(case when e.kind = 'bill'
                  then (case when e.reverses_id is null then e.amount_paise else -e.amount_paise end)
                  else 0 end)::bigint as credit_paise,
         sum(case when e.kind = 'payment'
                  then (case when e.reverses_id is null then e.amount_paise else -e.amount_paise end)
                  else 0 end)::bigint as debit_paise
    from public.party_entries e
   group by e.org_id, e.site_id, e.party_id
)
select t.org_id,
       t.site_id,
       t.party_id,
       t.credit_paise,
       t.debit_paise,
       (t.credit_paise - t.debit_paise)::bigint as balance_paise
  from totals t;

revoke all on public.party_balances from public, anon, authenticated;
grant select on public.party_balances to authenticated;

-- ------------------------------------------------------ views for the phone
-- security_invoker, so each caller gets the same rows the table policies give.
create view public.party_directory
with (security_invoker = true) as
select p.id, p.org_id, p.name
  from public.parties p;

create view public.party_ledger_lines
with (security_invoker = true) as
select e.id, e.org_id, e.site_id, e.party_id, e.entry_date, e.kind, e.amount_paise, e.note,
       e.reverses_id, e.recorded_by, e.created_at
  from public.party_entries e;

revoke all on public.party_directory, public.party_ledger_lines from public, anon, authenticated;
grant select on public.party_directory, public.party_ledger_lines to authenticated;

-- ------------------------------------------------------------ sync handlers
-- Thin, like sync_cash_entries: read the payload and call the writer. sync_push turns what it
-- raises into a verdict. 22023 / 22P02 / 23514 -> rejected (invalid_input); 42501 ->
-- permission_denied; 55000 -> invalid_state; 23505 -> conflict (duplicate); 23503 -> retry
-- (missing_parent).
--
-- sync_parties payload:       site_id, name
-- sync_party_entries payload: site_id, party_id, entry_date (YYYY-MM-DD), amount_paise (whole
--                             number)  required;  note, reverses_id  optional

create function public.sync_parties(p_record_id uuid, p_payload jsonb)
returns public.sync_result
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_bad_field text;
begin
  select f.key into v_bad_field
    from (values ('site_id', array['string']),
                 ('name',    array['string'])) as f (key, types)
   where coalesce(jsonb_typeof(p_payload -> f.key), 'null') <> all (f.types)
   limit 1;
  if v_bad_field is not null then
    raise exception 'payload field % is missing or has the wrong type', v_bad_field
      using errcode = '22023';
  end if;

  perform public.apply_party(p_record_id, (p_payload ->> 'site_id')::uuid, p_payload ->> 'name');

  return ('accepted', null)::public.sync_result;
end;
$$;

revoke all on function public.sync_parties(uuid, jsonb) from public, anon;
grant execute on function public.sync_parties(uuid, jsonb) to authenticated;

create function public.sync_party_entries(p_record_id uuid, p_payload jsonb)
returns public.sync_result
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_bad_field text;
begin
  select f.key into v_bad_field
    from (values ('site_id',      array['string']),
                 ('party_id',     array['string']),
                 ('entry_date',   array['string']),
                 ('amount_paise', array['number']),
                 ('note',         array['string', 'null']),
                 ('reverses_id',  array['string', 'null'])) as f (key, types)
   where coalesce(jsonb_typeof(p_payload -> f.key), 'null') <> all (f.types)
   limit 1;
  if v_bad_field is not null then
    raise exception 'payload field % is missing or has the wrong type', v_bad_field
      using errcode = '22023';
  end if;

  -- YYYY-MM-DD and nothing else: the cast alone would take 'today' on the server's clock.
  if (p_payload ->> 'entry_date') !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'entry_date must be YYYY-MM-DD' using errcode = '22P02';
  end if;

  perform public.apply_party_bill(
    p_record_id,
    (p_payload ->> 'site_id')::uuid,
    (p_payload ->> 'party_id')::uuid,
    (p_payload ->> 'entry_date')::date,
    (p_payload ->> 'amount_paise')::bigint,
    p_payload ->> 'note',
    (p_payload ->> 'reverses_id')::uuid
  );

  return ('accepted', null)::public.sync_result;
end;
$$;

revoke all on function public.sync_party_entries(uuid, jsonb) from public, anon;
grant execute on function public.sync_party_entries(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------- sync_push
-- 20261222120000 with 'parties' and 'party_entries' added. create or replace keeps the grants.

create or replace function public.sync_push(p_batch jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  -- The field entities (FEATURES.md, technical design §8). Adding one is a
  -- handler plus one entry here, never a new branch of logic (IMPROVEMENTS #4).
  c_entities constant text[] := array[
    'site_visits', 'attendance_days', 'attendance_entries', 'attendance_corrections',
    'daily_reports', 'report_photos',
    'material_transactions', 'worker_advances', 'cash_entries', 'material_requests',
    'parties', 'party_entries'
  ];
  c_max_records constant int := 100;

  v_records      jsonb;
  v_record       jsonb;
  v_entity       text;
  v_record_id    uuid;
  v_result       public.sync_result;
  v_results      jsonb := '[]'::jsonb;
  v_rate_limited boolean := false;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  -- 1. Rate limit, once per call, before anything else, so a malformed call
  --    still counts. Only PT429 means "slow down". Any other error, including
  --    the function being missing, fails the whole call: there is no skip.
  begin
    perform public.enforce_rate_limit('sync_push', 120, interval '1 minute');
  exception when sqlstate 'PT429' then
    v_rate_limited := true;
  end;

  -- 2. The envelope. A bad one is a phone bug, answered as a normal response
  --    rather than raised, so the rate-limit increment above is not rolled back.
  if jsonb_typeof(p_batch) is distinct from 'object' then
    return public.sync_push_envelope_error('not_an_object');
  end if;
  if p_batch -> 'version' is distinct from to_jsonb(1) then
    return public.sync_push_envelope_error('unsupported_version');
  end if;
  if jsonb_typeof(p_batch -> 'device_id') is distinct from 'string'
     or char_length(p_batch ->> 'device_id') not between 1 and 64 then
    return public.sync_push_envelope_error('invalid_device_id');
  end if;

  v_records := p_batch -> 'records';
  if jsonb_typeof(v_records) is distinct from 'array' then
    return public.sync_push_envelope_error('records_not_an_array');
  end if;
  if jsonb_array_length(v_records) > c_max_records then
    return public.sync_push_envelope_error('too_many_records');
  end if;
  if exists (
    select 1 from jsonb_array_elements(v_records) as r (item)
    where jsonb_typeof(item) is distinct from 'object'
       or jsonb_typeof(item -> 'entity') is distinct from 'string'
       or jsonb_typeof(item -> 'record_id') is distinct from 'string'
  ) then
    return public.sync_push_envelope_error('invalid_record_shape');
  end if;
  -- The outbox is keyed on (entity, record_id), so one batch never holds the
  -- same key twice. Two answers for one outbox row would be ambiguous.
  if exists (
    select 1 from jsonb_array_elements(v_records) as r (item)
    group by item ->> 'entity', lower(item ->> 'record_id')
    having count(*) > 1
  ) then
    return public.sync_push_envelope_error('duplicate_record');
  end if;

  -- 3. One verdict per record, in request order. Each record runs in its own
  --    sub-transaction, so one bad record never blocks or undoes another.
  for v_record in
    select r.item from jsonb_array_elements(v_records) with ordinality as r (item, n)
    order by r.n
  loop
    v_entity := v_record ->> 'entity';
    v_result := null;

    begin
      v_record_id := (v_record ->> 'record_id')::uuid;
    exception when invalid_text_representation then
      v_record_id := null;
    end;

    -- A refused batch answers every record the same way (ADR-009): nothing in
    -- it was looked at, so nothing in it can be called rejected yet.
    if v_rate_limited then
      v_result := ('retryable_error', 'rate_limited');
    elsif v_record_id is null then
      v_result := ('rejected', 'invalid_record_id');
    elsif not (v_entity = any (c_entities)) then
      v_result := ('rejected', 'unknown_entity');
    elsif jsonb_typeof(v_record -> 'payload') is distinct from 'object' then
      v_result := ('rejected', 'invalid_payload');
    -- The phone's save date (ADR-085 M5), when it sends one, is YYYY-MM-DD and nothing else.
    elsif v_record -> 'payload' ? 'saved_on'
          and (jsonb_typeof(v_record -> 'payload' -> 'saved_on') is distinct from 'string'
               or (v_record -> 'payload' ->> 'saved_on') !~ '^\d{4}-\d{2}-\d{2}$') then
      v_result := ('rejected', 'invalid_payload');
    else
      begin
        -- v_entity is one of c_entities, and %I quotes it, so this is not
        -- injectable.
        -- The back-date check reads the phone's save date from this setting. It lives for
        -- this record only: an exception below undoes it, and an accepted record clears it.
        perform set_config('alarsio.saved_on', coalesce(v_record -> 'payload' ->> 'saved_on', ''), true);
        execute format('select * from public.%I($1, $2)', 'sync_' || v_entity)
          into v_result
          using v_record_id, v_record -> 'payload';
        perform set_config('alarsio.saved_on', '', true);

        if v_result.verdict is null then
          raise exception 'sync handler for % returned no verdict', v_entity;
        end if;
        -- Only an accepted record may leave rows behind. Raising here rolls back
        -- whatever a rejecting or conflicting handler wrote; v_result survives,
        -- because PL/pgSQL variables are not rolled back. PS001 is private to
        -- this function; nothing else may raise it.
        if v_result.verdict <> 'accepted' then
          raise sqlstate 'PS001';
        end if;
      exception
        when sqlstate 'PS001' then
          null;
        when undefined_function then
          v_result := ('retryable_error', 'handler_unavailable');
        when insufficient_privilege then
          v_result := ('rejected', 'permission_denied');
        when check_violation or not_null_violation or data_exception then
          v_result := ('rejected', 'invalid_input');
        when unique_violation then
          v_result := ('conflict', 'duplicate');
        when foreign_key_violation then
          v_result := ('retryable_error', 'missing_parent');
        when serialization_failure or deadlock_detected or lock_not_available then
          v_result := ('retryable_error', 'busy');
        -- A guard refused a move the record's state does not allow, such as
        -- submitted back to draft (Daily Reporting) or a new assignment on an
        -- archived site (Sites). Sending it again cannot help. This must come
        -- after the lock clause above: a code ending in 000 matches its whole
        -- class, so this also catches 55P03 if it is reached first.
        when sqlstate '55000' then
          v_result := ('rejected', 'invalid_state');
        -- A lock trigger refused a write to a record a manager has already approved
        -- (Attendance's approved-day lock, agreed on #13). The phone is stale, and
        -- sending the same record again can only be refused again, so this is a
        -- conflict, never a retry. Only this exact code: PS409 shares no class with
        -- another clause (only a code ending in 000 matches a whole class), and the
        -- internal PS001 above is matched exactly, so the order is safe.
        when sqlstate 'PS409' then
          v_result := ('conflict', 'locked');
        -- The write is outside the user's back-date edit window (ADR-085 M5). Sending it
        -- again cannot help, so it is a refusal, not a retry.
        when sqlstate 'PS410' then
          v_result := ('rejected', 'outside_edit_window');
        when others then
          v_result := ('retryable_error', 'server_error');
      end;
    end if;

    v_results := v_results || jsonb_build_object(
      'entity',    v_entity,
      'record_id', v_record ->> 'record_id',
      'verdict',   v_result.verdict,
      'reason',    v_result.reason
    );
  end loop;

  return jsonb_build_object('results', v_results);
end;
$$;

-- ----------------------------------------------------- purge_closed_tenant
-- 20261206090000 with the party tables deleted before the sites and the organisation.
-- create or replace keeps the revoke.

create or replace function public.purge_closed_tenant(p_org_id uuid)
returns boolean
language plpgsql
set search_path = public
as $$
begin
  if auth.uid() is not null then
    raise exception 'database operator required' using errcode = '42501';
  end if;
  perform 1 from public.tenant_closures where org_id = p_org_id and purged_at is null
    and closed_at <= now() - interval '89 days' for update;
  if not found then return false; end if;

  -- Storage operators remove bytes through supported facilities. Never delete Storage
  -- metadata directly, and keep report metadata while the actual files remain.
  if exists (select 1 from storage.objects where bucket_id = 'report-photos'
    and name like p_org_id::text || '/%') then return false; end if;

  perform set_config('alarsio.tenant_retention_purge', p_org_id::text, true);

  delete from public.attendance_corrections where org_id = p_org_id;
  delete from public.wage_adjustments where org_id = p_org_id;
  delete from public.wage_period_reopens where org_id = p_org_id;
  delete from public.wage_line_days where org_id = p_org_id;
  delete from public.wage_lines where org_id = p_org_id;
  delete from public.wage_periods where org_id = p_org_id;
  delete from public.worker_advances where org_id = p_org_id and reverses_id is not null;
  delete from public.worker_advances where org_id = p_org_id;
  delete from public.cash_entries where org_id = p_org_id and reverses_id is not null;
  delete from public.cash_entries where org_id = p_org_id;
  delete from public.party_entries where org_id = p_org_id and reverses_id is not null;
  delete from public.party_entries where org_id = p_org_id;
  delete from public.parties where org_id = p_org_id;
  delete from public.attendance_entries where org_id = p_org_id;
  delete from public.attendance_days where org_id = p_org_id;
  delete from public.site_visits where org_id = p_org_id;
  delete from public.worker_site_assignments where org_id = p_org_id;
  delete from public.worker_wage_rates where org_id = p_org_id;
  delete from public.workers where org_id = p_org_id;
  delete from public.daily_report_revisions where org_id = p_org_id;
  delete from public.report_photos where org_id = p_org_id;
  delete from public.daily_reports where org_id = p_org_id;
  delete from public.material_requests where org_id = p_org_id;
  delete from public.material_transactions where org_id = p_org_id;
  delete from public.materials where org_id = p_org_id;
  delete from public.sites where org_id = p_org_id;
  delete from public.organizations where id = p_org_id;

  update public.tenant_closures set purged_at = now() where org_id = p_org_id;
  perform set_config('alarsio.tenant_retention_purge', '', true);
  return true;
end
$$;
