-- Photos for supplier bills and payment requests (ADR-088). Owner: Nikhil.
--
--   1. money_photos: one photo of one bill or one request. Metadata only, append-only.
--   2. The private money-photos bucket: a file is taken or read only when a row names it.
--   3. sync_money_photos, the handler sync_push calls for a photo's row.
--
-- Reading follows the money entry: the policy asks party_entries and payment_requests under the
-- caller's RLS, so a rule added there (hide amounts, ADR-085 M5) covers the photos too.
--
-- sync_push and purge_closed_tenant below are 20261224100000 with the new table added.

-- -------------------------------------------------------- 1. money_photos
-- Targets for the composite foreign keys that keep a photo at its entry's site.
alter table public.party_entries
  add constraint party_entries_place_key unique (id, site_id, org_id);
alter table public.payment_requests
  add constraint payment_requests_place_key unique (id, site_id, org_id);

create table public.money_photos (
  -- Made on the phone, so a replayed push lands on the same row.
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null,
  site_id      uuid not null,
  bill_id      uuid,
  request_id   uuid,
  storage_path text not null unique,
  -- The same limits as the bucket below.
  size_bytes   integer not null check (size_bytes between 1 and 10485760),
  content_type text not null check (content_type in ('image/jpeg', 'image/png', 'image/webp')),
  uploaded_by  uuid not null default auth.uid() references auth.users (id),
  created_at   timestamptz not null default now(),

  constraint money_photos_one_record check (num_nonnulls(bill_id, request_id) = 1),
  constraint money_photos_bill_fk foreign key (bill_id, site_id, org_id)
    references public.party_entries (id, site_id, org_id) on delete restrict,
  constraint money_photos_request_fk foreign key (request_id, site_id, org_id)
    references public.payment_requests (id, site_id, org_id) on delete restrict,
  -- <org>/<site>/<bill or request>/<photo>.<ext>, so a file cannot be filed elsewhere.
  constraint money_photos_path_shape check (
    storage_path = org_id::text || '/' || site_id::text || '/' || coalesce(bill_id, request_id)::text
                   || '/' || id::text || '.'
                   || case content_type
                        when 'image/jpeg' then 'jpg'
                        when 'image/png'  then 'png'
                        else 'webp'
                      end
  )
);

create index money_photos_bill_idx on public.money_photos (bill_id) where bill_id is not null;
create index money_photos_request_idx on public.money_photos (request_id) where request_id is not null;
create index money_photos_uploaded_by_idx on public.money_photos (uploaded_by);

alter table public.money_photos enable row level security;

revoke all on public.money_photos from public, anon, authenticated;
grant select on public.money_photos to authenticated;
grant insert (id, org_id, site_id, bill_id, request_id, storage_path, size_bytes, content_type)
  on public.money_photos to authenticated;

create policy money_photos_select on public.money_photos
  for select to authenticated
  using (
    exists (select 1 from public.party_entries e where e.id = money_photos.bill_id)
    or exists (select 1 from public.payment_requests r where r.id = money_photos.request_id)
  );

-- Only the person who recorded the bill or asked for the payment adds its photos.
create policy money_photos_insert on public.money_photos
  for insert to authenticated
  with check (
    uploaded_by = auth.uid()
    and (
      exists (select 1 from public.party_entries e
               where e.id = money_photos.bill_id and e.recorded_by = auth.uid()
                 and e.kind = 'bill' and e.reverses_id is null)
      or exists (select 1 from public.payment_requests r
                  where r.id = money_photos.request_id and r.requested_by = auth.uid())
    )
  );

-- Runs after the insert policy, so only an allowed caller learns anything. The lock stops two
-- uploads from both being the third.
create function public.money_photos_check_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(coalesce(new.bill_id, new.request_id)::text, 0));
  if (select count(*) from public.money_photos p
       where p.bill_id = new.bill_id or p.request_id = new.request_id) > 3 then
    raise exception 'a bill or request has at most 3 photos' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.money_photos_check_limit() from public, anon, authenticated;

create trigger money_photos_check_limit
  after insert on public.money_photos
  for each row execute function public.money_photos_check_limit();

-- Append-only, like the ledger. Only the tenant purge may delete.
create trigger money_photos_block_mutation
  before update or delete on public.money_photos
  for each row execute function public.block_party_mutation();
create trigger money_photos_block_truncate
  before truncate on public.money_photos
  for each statement execute function public.block_party_mutation();

create trigger money_photos_audit
  after insert or update or delete on public.money_photos
  for each row execute function public.write_audit();

-- ------------------------------------------------------------- 2. bucket
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('money-photos', 'money-photos', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public             = false,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- No update or delete policy: no client can replace or remove a stored photo.
create policy money_photos_objects_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'money-photos'
    and exists (select 1 from public.money_photos p
                 where p.storage_path = storage.objects.name and p.uploaded_by = auth.uid())
  );

create policy money_photos_objects_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'money-photos'
    and exists (select 1 from public.money_photos p where p.storage_path = storage.objects.name)
  );

-- ------------------------------------------------------- 3. sync handler
-- Did the caller make this bill or request? Tells "yours, but you lost the site" (rejected) from
-- "not here yet" (retry). About anyone else's it says only false, like a missing id.
create function public.is_own_money_record(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.party_entries e where e.id = p_id and e.recorded_by = auth.uid())
      or exists (select 1 from public.payment_requests r where r.id = p_id and r.requested_by = auth.uid())
$$;

revoke all on function public.is_own_money_record(uuid) from public, anon;
grant execute on function public.is_own_money_record(uuid) to authenticated;

create function public.sync_money_photos(p_record_id uuid, p_payload jsonb)
returns public.sync_result
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_bad_field text;
  v_bill      uuid;
  v_request   uuid;
  v_path      text;
  v_size      integer;
  v_type      text;
  v_site      uuid;
  v_org       uuid;
  v_existing  public.money_photos;
begin
  select f.key into v_bad_field
    from (values ('bill_id',      array['string', 'null']),
                 ('request_id',   array['string', 'null']),
                 ('storage_path', array['string']),
                 ('size_bytes',   array['number']),
                 ('content_type', array['string'])) as f (key, types)
   where coalesce(jsonb_typeof(p_payload -> f.key), 'null') <> all (f.types)
   limit 1;
  if v_bad_field is not null then
    raise exception 'payload field % is missing or has the wrong type', v_bad_field
      using errcode = '22023';
  end if;

  v_bill    := (p_payload ->> 'bill_id')::uuid;
  v_request := (p_payload ->> 'request_id')::uuid;
  v_path    := p_payload ->> 'storage_path';
  v_size    := (p_payload ->> 'size_bytes')::integer;
  v_type    := p_payload ->> 'content_type';
  if num_nonnulls(v_bill, v_request) <> 1 then
    raise exception 'a photo belongs to one bill or one request' using errcode = '22023';
  end if;

  select * into v_existing from public.money_photos where id = p_record_id;
  if not found then
    -- Under the caller's RLS: the entry's site and organisation are the photo's.
    if v_bill is not null then
      select e.site_id, e.org_id into v_site, v_org from public.party_entries e where e.id = v_bill;
    else
      select r.site_id, r.org_id into v_site, v_org from public.payment_requests r where r.id = v_request;
    end if;
    if not found then
      if public.is_own_money_record(coalesce(v_bill, v_request)) then
        raise exception 'not permitted to add this photo' using errcode = '42501';
      end if;
      -- The phone sends a bill or request before its photos, so it is on its way.
      raise exception 'the bill or request has not arrived yet' using errcode = '23503';
    end if;

    insert into public.money_photos
      (id, org_id, site_id, bill_id, request_id, storage_path, size_bytes, content_type)
    values (p_record_id, v_org, v_site, v_bill, v_request, v_path, v_size, v_type)
    on conflict (id) do nothing;
    if found then
      return ('accepted', null)::public.sync_result;
    end if;
    -- Lost a race with the same id.
    select * into v_existing from public.money_photos where id = p_record_id;
  end if;

  if (v_existing.uploaded_by, v_existing.bill_id, v_existing.request_id, v_existing.storage_path,
      v_existing.size_bytes, v_existing.content_type)
     is distinct from (auth.uid(), v_bill, v_request, v_path, v_size, v_type) then
    raise exception 'photo % already holds other content', p_record_id using errcode = '23505';
  end if;
  return ('accepted', null)::public.sync_result;
end;
$$;

revoke all on function public.sync_money_photos(uuid, jsonb) from public, anon;
grant execute on function public.sync_money_photos(uuid, jsonb) to authenticated;

-- ----------------------------------------------------------------- sync_push
-- 20261224100000 with money_photos added to the list. create or replace keeps the revoke.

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
    'parties', 'party_entries', 'payment_requests', 'money_photos'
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
-- 20261224100000 with the money photos deleted first, and their bucket checked too.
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
  -- metadata directly, and keep the photo rows while the actual files remain.
  if exists (select 1 from storage.objects where bucket_id in ('report-photos', 'money-photos')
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
  delete from public.money_photos where org_id = p_org_id;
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
