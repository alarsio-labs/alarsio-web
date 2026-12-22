-- Payment requests (ADR-085, money control): a supervisor asks the office to pay a party.
--
-- The office answers on the web or the phone. "Paid" writes, in one transaction, a cash entry
-- (tagged office by default, so the site's box does not move; the reviewer, the owner or an
-- accountant of the site, may tag it site) and a payment in the party's account, and links both to
-- the request. "Declined" needs a reason. A paid request can be undone: both rows are cancelled by
-- reversal rows, never edited.
--
-- A payment is never more than what the site owes the party (party_balances). A request above it
-- is refused, and so is "paid" if the balance has fallen since (a bill was cancelled, or another
-- request was paid). There is no prepayment: the office records the bill first.
--
--   1. payment_requests: one row per request. The supervisor inserts it (RLS, column grants,
--      the phone through sync_payment_requests); only the two functions below change it.
--   2. review_payment_request() and undo_payment_request(): owner or an accountant of the site.
--   3. record_party_payment(): the party ledger's payment writer. Internal: no client may call it.
--   4. party_owed_paise() and guard triggers: the overpay check, and a request's history
--      (no delete, no truncate, no change to who asked, what, or the ledger rows it links).
--   5. A bill reversal waits for a payment being made (lock_party_balance), and cash that paid a
--      request is reversed only by Undo.
--   6. payment_request_status: the published view the screens read.
--
-- sync_push below is 20261223100000 with one more entity, and purge_closed_tenant is the same
-- with the new table deleted first (it points at both ledgers), so a closed tenant still purges.

-- ------------------------------------------------------ 1. payment_requests
create table public.payment_requests (
  -- Made on the phone, so a replayed push lands on the same row.
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null,
  site_id       uuid not null,
  party_id      uuid not null,
  amount_paise  bigint not null check (amount_paise > 0 and amount_paise <= 1000000000),
  note          text check (note is null or (note = btrim(note) and char_length(note) between 1 and 500)),
  status        text not null default 'pending' check (status in ('pending', 'paid', 'declined', 'undone')),
  requested_by  uuid not null references auth.users (id),
  requested_at  timestamptz not null default now(),
  reviewed_by   uuid references auth.users (id),
  reviewed_at   timestamptz,
  reason        text check (reason is null or (reason = btrim(reason) and char_length(reason) between 1 and 1000)),
  -- The two ledger rows a paid request wrote.
  cash_entry_id  uuid references public.cash_entries (id) on delete restrict,
  party_entry_id uuid references public.party_entries (id) on delete restrict,
  undone_by     uuid references auth.users (id),
  undone_at     timestamptz,

  constraint payment_requests_site_fk foreign key (site_id, org_id)
    references public.sites (id, org_id) on delete restrict,
  constraint payment_requests_party_fk foreign key (party_id, org_id)
    references public.parties (id, org_id) on delete restrict,
  constraint payment_requests_decision_consistent check (
    (status = 'pending') = (reviewed_at is null)
    and (reviewed_by is null or reviewed_at is not null)
    and (status = 'declined') = (reason is not null)
    and (cash_entry_id is null) = (party_entry_id is null)
    and (status in ('paid', 'undone')) = (cash_entry_id is not null)
    and (status = 'undone') = (undone_at is not null)
    and (undone_by is null or undone_at is not null)
  )
);

create index payment_requests_site_idx on public.payment_requests (site_id, requested_at desc);
create index payment_requests_party_idx on public.payment_requests (party_id);
-- The office's queue: the pending requests of an organisation, oldest first.
create index payment_requests_queue_idx on public.payment_requests (org_id, status, requested_at);
-- Foreign keys: so a delete in the ledgers or in auth.users does not scan this table.
create index payment_requests_cash_entry_idx on public.payment_requests (cash_entry_id) where cash_entry_id is not null;
create index payment_requests_party_entry_idx on public.payment_requests (party_entry_id) where party_entry_id is not null;
create index payment_requests_requested_by_idx on public.payment_requests (requested_by);
create index payment_requests_reviewed_by_idx on public.payment_requests (reviewed_by) where reviewed_by is not null;
create index payment_requests_undone_by_idx on public.payment_requests (undone_by) where undone_by is not null;

alter table public.payment_requests enable row level security;

revoke all on public.payment_requests from public, anon, authenticated;
grant select on public.payment_requests to authenticated;
-- Only the columns a supervisor decides. Status and the review are set by the functions below.
grant insert (id, org_id, site_id, party_id, amount_paise, note, requested_by)
  on public.payment_requests to authenticated;

-- Who sees money at a site sees its requests: the owner and the accountants of the site, and the
-- supervisors assigned to it (the same rule as the cash book).
create policy payment_requests_select on public.payment_requests
  for select to authenticated
  using ((public.can_view_wages(org_id) and public.has_site_access(site_id)) or public.can_record_on_site(site_id));

-- Only an assigned supervisor of an open site asks, and only as themselves.
create policy payment_requests_insert on public.payment_requests
  for insert to authenticated
  with check (
    requested_by = auth.uid()
    and public.can_record_on_site(site_id)
  );

create trigger payment_requests_audit
  after insert or update or delete on public.payment_requests
  for each row execute function public.write_audit();

-- ------------------------------------------- 4. overpay check and guards
-- What the site owes the party now: bills less payments, net of reversals. Zero when the party
-- has no entry at the site. Internal, like record_party_payment: a definer reads every row.
create function public.party_owed_paise(p_site_id uuid, p_party_id uuid)
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select b.balance_paise from public.party_balances b
                    where b.site_id = p_site_id and b.party_id = p_party_id), 0)::bigint
$$;

revoke all on function public.party_owed_paise(uuid, uuid) from public, anon, authenticated;

-- A request above what is owed is refused when it is made, however it arrives (sync or direct).
-- It runs after the insert policy, so only a caller who may ask here learns anything. 23514 reaches the phone as a refused record with invalid_input. Review checks again at "paid".
-- A party this organisation does not hold is left to the foreign key (23503, the phone retries).
create function public.payment_requests_check_amount()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from public.parties p where p.id = new.party_id and p.org_id = new.org_id)
     and new.amount_paise > public.party_owed_paise(new.site_id, new.party_id) then
    raise exception 'the request is more than the site owes this party' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.payment_requests_check_amount() from public, anon, authenticated;

create trigger payment_requests_check_amount
  after insert on public.payment_requests
  for each row execute function public.payment_requests_check_amount();

-- One lock per site and party, held to the end of the transaction. A payment takes it before
-- reading what is owed, and a bill reversal takes it too, so neither misses the other.
create function public.lock_party_balance(p_site_id uuid, p_party_id uuid)
returns void
language sql
set search_path = public
as $$
  select pg_advisory_xact_lock(hashtextextended(p_site_id::text || p_party_id::text, 0))
$$;

revoke all on function public.lock_party_balance(uuid, uuid) from public, anon, authenticated;

create function public.party_entries_lock_balance()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  perform public.lock_party_balance(new.site_id, new.party_id);
  return new;
end;
$$;

revoke all on function public.party_entries_lock_balance() from public, anon, authenticated;

create trigger party_entries_lock_balance
  before insert on public.party_entries
  for each row when (new.kind = 'bill' and new.reverses_id is not null)
  execute function public.party_entries_lock_balance();

-- Cash that paid a request is reversed with its party payment, by undo_payment_request(), which
-- marks the request undone first. Cancelling the cash alone would leave the party paid.
create function public.cash_entries_keep_paid_request()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from public.payment_requests r
              where r.cash_entry_id = new.reverses_id and r.status = 'paid') then
    raise exception 'this entry paid a request: undo the payment instead' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.cash_entries_keep_paid_request() from public, anon, authenticated;

create trigger cash_entries_keep_paid_request
  before insert on public.cash_entries
  for each row when (new.reverses_id is not null)
  execute function public.cash_entries_keep_paid_request();

-- A request is history: it is never deleted (except by the tenant purge), and who asked, what for
-- and the two ledger rows it links never change once set. Status and the review move through
-- review_payment_request() and undo_payment_request().
create function public.block_payment_request_change()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE' and auth.uid() is null then
    if public.tenant_retention_delete_allowed(old.org_id, 'purge') then return old; end if;
  end if;
  if tg_op = 'UPDATE'
     and (new.id, new.org_id, new.site_id, new.party_id, new.amount_paise, new.note, new.requested_by, new.requested_at)
         is not distinct from
         (old.id, old.org_id, old.site_id, old.party_id, old.amount_paise, old.note, old.requested_by, old.requested_at)
     and (old.cash_entry_id is null or new.cash_entry_id = old.cash_entry_id)
     and (old.party_entry_id is null or new.party_entry_id = old.party_entry_id) then
    return new;
  end if;
  raise exception 'payment_requests is a record of requests: % is not allowed', tg_op
    using errcode = '42501';
end;
$$;

revoke all on function public.block_payment_request_change() from public, anon, authenticated;

create trigger payment_requests_block_change
  before update or delete on public.payment_requests
  for each row execute function public.block_payment_request_change();
create trigger payment_requests_block_truncate
  before truncate on public.payment_requests
  for each statement execute function public.block_payment_request_change();

-- -------------------------------------------------- 3. record_party_payment
-- The payment side of the party ledger. Not granted to any client: it trusts its caller, who has
-- already checked the permission, and writes a payment or the reversal of one.
create function public.record_party_payment(
  p_id           uuid,
  p_site_id      uuid,
  p_party_id     uuid,
  p_entry_date   date,
  p_amount_paise bigint,
  p_note         text,
  p_reverses_id  uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.party_entries
    (id, org_id, site_id, party_id, entry_date, kind, amount_paise, note, reverses_id, recorded_by)
  select p_id, s.org_id, p_site_id, p_party_id, p_entry_date, 'payment', p_amount_paise,
         nullif(btrim(p_note), ''), p_reverses_id, auth.uid()
    from public.sites s
   where s.id = p_site_id;
end;
$$;

revoke all on function public.record_party_payment(uuid, uuid, uuid, date, bigint, text, uuid)
  from public, anon, authenticated;

-- -------------------------------------------------- 2. review and undo
create function public.review_payment_request(
  p_request_id uuid,
  p_decision   text,
  p_reason     text default null,
  p_source     text default 'office',
  p_paid_on    date default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid     uuid := auth.uid();
  v_req     public.payment_requests%rowtype;
  v_reason  text := nullif(btrim(p_reason), '');
  v_party   text;
  v_cash    uuid := gen_random_uuid();
  v_entry   uuid := gen_random_uuid();
  v_paid_on date := coalesce(p_paid_on, (now() at time zone 'Asia/Kolkata')::date);
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_decision is null or p_decision not in ('paid', 'declined') then
    raise exception 'decision must be paid or declined' using errcode = '22023';
  end if;

  select * into v_req from public.payment_requests where id = p_request_id for update;
  if not found
     or not (public.can_view_wages(v_req.org_id) and public.has_site_access(v_req.site_id)) then
    raise exception 'not permitted to review this request' using errcode = '42501';
  end if;

  -- A repeated answer is a replay, not a second payment.
  if v_req.status = p_decision then
    return;
  end if;
  if v_req.status <> 'pending' then
    raise exception 'a decided request cannot be changed' using errcode = '55000';
  end if;

  if p_decision = 'declined' then
    if v_reason is null or char_length(v_reason) > 1000 then
      raise exception 'a decline needs a reason of 1 to 1000 characters' using errcode = '22023';
    end if;
    update public.payment_requests
       set status = 'declined', reviewed_by = v_uid, reviewed_at = now(), reason = v_reason
     where id = p_request_id;
    return;
  end if;

  -- Paid. Both rows or neither: a refusal below (an archived site, a bad tag) rolls this back.
  perform public.lock_party_balance(v_req.site_id, v_req.party_id);
  if v_req.amount_paise > public.party_owed_paise(v_req.site_id, v_req.party_id) then
    raise exception 'the request is more than the site owes this party' using errcode = '23514';
  end if;
  select p.name into v_party from public.parties p where p.id = v_req.party_id;
  perform public.apply_cash_entry(
    v_cash, v_req.site_id, v_paid_on, 'other', v_req.amount_paise,
    left('Payment to ' || v_party || coalesce(' - ' || v_req.note, ''), 500),
    null, p_source);
  perform public.record_party_payment(
    v_entry, v_req.site_id, v_req.party_id, v_paid_on, v_req.amount_paise, v_req.note, null);

  update public.payment_requests
     set status = 'paid', reviewed_by = v_uid, reviewed_at = now(),
         cash_entry_id = v_cash, party_entry_id = v_entry
   where id = p_request_id;
end;
$$;

revoke all on function public.review_payment_request(uuid, text, text, text, date) from public, anon;
grant execute on function public.review_payment_request(uuid, text, text, text, date) to authenticated;

create function public.undo_payment_request(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid  uuid := auth.uid();
  v_req  public.payment_requests%rowtype;
  v_cash public.cash_entries%rowtype;
  v_pay  public.party_entries%rowtype;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  select * into v_req from public.payment_requests where id = p_request_id for update;
  if not found
     or not (public.can_view_wages(v_req.org_id) and public.has_site_access(v_req.site_id)) then
    raise exception 'not permitted to undo this payment' using errcode = '42501';
  end if;

  if v_req.status = 'undone' then
    return;
  end if;
  if v_req.status <> 'paid' then
    raise exception 'only a paid request can be undone' using errcode = '55000';
  end if;

  select * into v_cash from public.cash_entries where id = v_req.cash_entry_id;
  select * into v_pay from public.party_entries where id = v_req.party_entry_id;

  -- First, so the cash guard lets the reversal through. A failure below rolls this back.
  update public.payment_requests set status = 'undone', undone_by = v_uid, undone_at = now()
   where id = p_request_id;

  -- Each reversal repeats its row's day, amount and tag, as the ledgers require.
  perform public.apply_cash_entry(
    gen_random_uuid(), v_cash.site_id, v_cash.entry_date, v_cash.category, v_cash.amount_paise,
    null, v_cash.id, v_cash.source);
  perform public.record_party_payment(
    gen_random_uuid(), v_pay.site_id, v_pay.party_id, v_pay.entry_date, v_pay.amount_paise,
    null, v_pay.id);
end;
$$;

revoke all on function public.undo_payment_request(uuid) from public, anon;
grant execute on function public.undo_payment_request(uuid) to authenticated;

-- -------------------------------------------------- 6. published view
-- What the screens and other modules read (ADR-085 M9). security_invoker: the table's RLS decides.
create view public.payment_request_status
with (security_invoker = true)
as
select id, org_id, site_id, party_id, amount_paise, note, status, requested_by, requested_at,
       reviewed_at, reason, cash_entry_id, undone_at
  from public.payment_requests;

revoke all on public.payment_request_status from public, anon, authenticated;
grant select on public.payment_request_status to authenticated;

-- ------------------------------------------------------ sync handler
create function public.sync_payment_requests(p_record_id uuid, p_payload jsonb)
returns public.sync_result
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_bad_field text;
  v_site      uuid;
  v_party     uuid;
  v_amount    bigint;
  v_note      text := nullif(btrim(p_payload ->> 'note'), '');
  v_org_id    uuid;
  v_existing  public.payment_requests;
begin
  select f.key into v_bad_field
    from (values ('site_id',      array['string']),
                 ('party_id',     array['string']),
                 ('amount_paise', array['number']),
                 ('note',         array['string', 'null'])) as f (key, types)
   where coalesce(jsonb_typeof(p_payload -> f.key), 'null') <> all (f.types)
   limit 1;
  if v_bad_field is not null then
    raise exception 'payload field % is missing or has the wrong type', v_bad_field
      using errcode = '22023';
  end if;

  v_site   := (p_payload ->> 'site_id')::uuid;
  v_party  := (p_payload ->> 'party_id')::uuid;
  v_amount := (p_payload ->> 'amount_paise')::bigint;

  -- A replay of the same request is accepted, whatever has happened to it since.
  select * into v_existing from public.payment_requests where id = p_record_id;
  if not found then
    -- Under the caller's RLS, so a site they cannot see is the same refusal as no site.
    select d.org_id into v_org_id from public.site_directory d where d.id = v_site;
    if not found then
      raise exception 'not permitted to request a payment at this site' using errcode = '42501';
    end if;

    insert into public.payment_requests (id, org_id, site_id, party_id, amount_paise, note, requested_by)
    values (p_record_id, v_org_id, v_site, v_party, v_amount, v_note, auth.uid())
    on conflict (id) do nothing;
    if found then
      return ('accepted', null)::public.sync_result;
    end if;
    -- Lost a race with the same id.
    select * into v_existing from public.payment_requests where id = p_record_id;
  end if;

  if (v_existing.requested_by, v_existing.site_id, v_existing.party_id, v_existing.amount_paise, v_existing.note)
     is distinct from (auth.uid(), v_site, v_party, v_amount, v_note) then
    raise exception 'request % already holds other content', p_record_id using errcode = '23505';
  end if;
  return ('accepted', null)::public.sync_result;
end;
$$;

revoke all on function public.sync_payment_requests(uuid, jsonb) from public, anon;
grant execute on function public.sync_payment_requests(uuid, jsonb) to authenticated;

-- ----------------------------------------------------------------- sync_push
-- 20261223100000 with payment_requests added to the list. create or replace keeps the revoke.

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
    'parties', 'party_entries', 'payment_requests'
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
-- 20261223100000 with the requests deleted first: they point at both ledgers.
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
  delete from public.payment_requests where org_id = p_org_id;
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
