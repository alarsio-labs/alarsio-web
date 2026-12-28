-- Materials and Offline Sync: finish material requests (ADR-092, issue #476).
-- Owner: Nikhil's modules, built by Manish.
--
--   1. A request says when it is needed, and can be marked sent.
--   2. One photo per request, in its own table and private bucket.
--   3. material_request_receipts links a request to the receipt that brought the material. The
--      stock ledger is unchanged: the receipt still enters through apply_material_transaction().
--
-- Every write asks the switch (PS411). sync_material_requests, review_material_request and
-- sync_push are their versions from 20261228100000, and purge_closed_tenant from 20270101090000,
-- with only the above added.

-- ---------------------------------------------------------------- 1. request
alter table public.material_requests add column needed_by date;
grant insert (needed_by) on public.material_requests to authenticated;

alter table public.material_requests
  drop constraint material_requests_status_check,
  add constraint material_requests_status_check check (status in ('pending', 'approved', 'sent', 'rejected')),
  -- Target of the composite foreign keys that keep a photo and a receipt at the request's site.
  add constraint material_requests_place_key unique (id, site_id, org_id);

create or replace function public.sync_material_requests(p_record_id uuid, p_payload jsonb)
returns public.sync_result
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_bad_field text;
  v_material  uuid;
  v_quantity  numeric;
  v_note      text := nullif(btrim(p_payload ->> 'note'), '');
  v_needed    date;
  v_site_id   uuid;
  v_org_id    uuid;
  v_existing  public.material_requests;
begin
  select f.key into v_bad_field
    from (values ('material_id', array['string']),
                 ('quantity',    array['number']),
                 ('note',        array['string', 'null']),
                 ('needed_by',   array['string', 'null'])) as f (key, types)
   where coalesce(jsonb_typeof(p_payload -> f.key), 'null') <> all (f.types)
   limit 1;
  if v_bad_field is not null then
    raise exception 'payload field % is missing or has the wrong type', v_bad_field
      using errcode = '22023';
  end if;

  -- YYYY-MM-DD and nothing else: the cast alone would take 'today' on the server's clock.
  if (p_payload ->> 'needed_by') !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'needed_by must be YYYY-MM-DD' using errcode = '22P02';
  end if;
  v_needed   := (p_payload ->> 'needed_by')::date;
  v_material := (p_payload ->> 'material_id')::uuid;
  v_quantity := (p_payload ->> 'quantity')::numeric;

  select * into v_existing from public.material_requests where id = p_record_id;
  if found then
    if v_existing.requested_by = auth.uid()
       and v_existing.material_id = v_material
       and v_existing.quantity = v_quantity
       and v_existing.note is not distinct from v_note
       and v_existing.needed_by is not distinct from v_needed then
      return ('accepted', null)::public.sync_result;
    end if;
    raise exception 'request % already holds other content', p_record_id using errcode = '23505';
  end if;

  -- Under the caller's RLS, so a material they cannot see is the same refusal as no material.
  select m.site_id, m.org_id into v_site_id, v_org_id
    from public.materials m
   where m.id = v_material;
  if not found then
    raise exception 'not permitted to request this material' using errcode = '42501';
  end if;

  -- After the retry check above, so a request the server already holds is still accepted.
  if not public.module_enabled(v_org_id, 'material_requests') then
    raise exception 'material requests are switched off' using errcode = 'PS411';
  end if;

  insert into public.material_requests (id, org_id, site_id, material_id, quantity, note, needed_by, requested_by)
  values (p_record_id, v_org_id, v_site_id, v_material, v_quantity, v_note, v_needed, auth.uid());

  return ('accepted', null)::public.sync_result;
end;
$$;

create or replace function public.review_material_request(p_request_id uuid, p_decision text, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid    uuid := auth.uid();
  v_site   uuid;
  v_org    uuid;
  v_status text;
  v_reason text := nullif(btrim(p_reason), '');
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_decision is null or p_decision not in ('approved', 'sent', 'rejected') then
    raise exception 'decision must be approved, sent or rejected' using errcode = '22023';
  end if;

  select r.site_id, r.org_id, r.status
    into v_site, v_org, v_status
    from public.material_requests r
   where r.id = p_request_id
     for update;

  if not found or not public.can_review_site(v_site) then
    raise exception 'not permitted to review this request' using errcode = '42501';
  end if;

  if v_status = p_decision then
    return;
  end if;
  if not public.module_enabled(v_org, 'material_requests') then
    raise exception 'material requests are switched off' using errcode = 'PS411';
  end if;
  -- Final once decided, except that an approved request can then be marked sent. One already
  -- received is done.
  if not (v_status = 'pending' or (v_status = 'approved' and p_decision = 'sent'))
     or exists (select 1 from public.material_request_receipts x where x.request_id = p_request_id) then
    raise exception 'a decided request cannot be changed' using errcode = '55000';
  end if;
  if p_decision = 'rejected' and (v_reason is null or char_length(v_reason) > 1000) then
    raise exception 'a rejection needs a reason of 1 to 1000 characters' using errcode = '22023';
  end if;

  update public.material_requests
     set status      = p_decision,
         reviewed_by = v_uid,
         reviewed_at = now(),
         reason      = case when p_decision = 'rejected' then v_reason end
   where id = p_request_id;
end;
$$;

-- ---------------------------------------------------------------- 2. photo
create table public.material_request_photos (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null,
  site_id      uuid not null,
  request_id   uuid not null,
  storage_path text not null unique,
  size_bytes   integer not null check (size_bytes > 0 and size_bytes <= 10485760),
  content_type text not null check (content_type in ('image/jpeg', 'image/png', 'image/webp')),
  uploaded_by  uuid not null default auth.uid() references auth.users (id),
  created_at   timestamptz not null default now(),
  constraint material_request_photos_once unique (request_id),
  constraint material_request_photos_request_fk foreign key (request_id, site_id, org_id)
    references public.material_requests (id, site_id, org_id) on delete restrict,
  constraint material_request_photos_path_shape check (
    storage_path = org_id::text || '/' || site_id::text || '/' || request_id::text || '/' || id::text || '.'
                   || case content_type
                        when 'image/jpeg' then 'jpg'
                        when 'image/png'  then 'png'
                        else 'webp'
                      end
  )
);

alter table public.material_request_photos enable row level security;
revoke all on public.material_request_photos from public, anon, authenticated;
grant select on public.material_request_photos to authenticated;
grant insert (id, org_id, site_id, request_id, storage_path, size_bytes, content_type)
  on public.material_request_photos to authenticated;

create policy material_request_photos_select on public.material_request_photos
  for select to authenticated
  using (public.has_site_access(site_id));

-- Only the person who asked adds the photo.
create policy material_request_photos_insert on public.material_request_photos
  for insert to authenticated
  with check (
    uploaded_by = auth.uid()
    and public.module_enabled(org_id, 'material_requests')
    and exists (select 1 from public.material_requests r
                 where r.id = material_request_photos.request_id and r.requested_by = auth.uid())
  );

create trigger material_request_photos_block_mutation
  before update or delete on public.material_request_photos
  for each row execute function public.block_party_mutation();
create trigger material_request_photos_block_truncate
  before truncate on public.material_request_photos
  for each statement execute function public.block_party_mutation();
create trigger material_request_photos_audit
  after insert or update or delete on public.material_request_photos
  for each row execute function public.write_audit();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('material-request-photos', 'material-request-photos', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public             = false,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- No update or delete policy: no client can replace or remove a stored photo.
create policy material_request_photos_objects_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'material-request-photos'
    and exists (select 1 from public.material_request_photos p
                 where p.storage_path = storage.objects.name and p.uploaded_by = auth.uid())
  );

create policy material_request_photos_objects_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'material-request-photos'
    and exists (select 1 from public.material_request_photos p where p.storage_path = storage.objects.name)
  );

create function public.sync_material_request_photos(p_record_id uuid, p_payload jsonb)
returns public.sync_result
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_bad_field text;
  v_request   uuid;
  v_path      text;
  v_size      integer;
  v_type      text;
  v_site      uuid;
  v_org       uuid;
  v_existing  public.material_request_photos;
begin
  select f.key into v_bad_field
    from (values ('request_id',   array['string']),
                 ('storage_path', array['string']),
                 ('size_bytes',   array['number']),
                 ('content_type', array['string'])) as f (key, types)
   where coalesce(jsonb_typeof(p_payload -> f.key), 'null') <> all (f.types)
   limit 1;
  if v_bad_field is not null then
    raise exception 'payload field % is missing or has the wrong type', v_bad_field
      using errcode = '22023';
  end if;

  v_request := (p_payload ->> 'request_id')::uuid;
  v_path    := p_payload ->> 'storage_path';
  v_size    := (p_payload ->> 'size_bytes')::integer;
  v_type    := p_payload ->> 'content_type';

  select * into v_existing from public.material_request_photos where id = p_record_id;
  if found then
    if (v_existing.uploaded_by, v_existing.request_id, v_existing.storage_path, v_existing.size_bytes, v_existing.content_type)
       is distinct from (auth.uid(), v_request, v_path, v_size, v_type) then
      raise exception 'photo % already holds other content', p_record_id using errcode = '23505';
    end if;
    return ('accepted', null)::public.sync_result;
  end if;

  select r.site_id, r.org_id into v_site, v_org from public.material_requests r where r.id = v_request;
  if not found then
    -- The phone sends a request before its photo, so it is on its way.
    raise exception 'the request has not arrived yet' using errcode = '23503';
  end if;
  if not public.module_enabled(v_org, 'material_requests') then
    raise exception 'material requests are switched off' using errcode = 'PS411';
  end if;

  insert into public.material_request_photos (id, org_id, site_id, request_id, storage_path, size_bytes, content_type)
  values (p_record_id, v_org, v_site, v_request, v_path, v_size, v_type);
  return ('accepted', null)::public.sync_result;
end;
$$;

revoke all on function public.sync_material_request_photos(uuid, jsonb) from public, anon;
grant execute on function public.sync_material_request_photos(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------- 3. receipt
create table public.material_request_receipts (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null,
  site_id        uuid not null,
  request_id     uuid not null,
  transaction_id uuid not null references public.material_transactions (id) on delete restrict,
  linked_by      uuid not null default auth.uid() references auth.users (id),
  linked_at      timestamptz not null default now(),
  -- One receipt closes one request. A request may have more than one.
  constraint material_request_receipts_once unique (transaction_id),
  constraint material_request_receipts_request_fk foreign key (request_id, site_id, org_id)
    references public.material_requests (id, site_id, org_id) on delete restrict
);
create index material_request_receipts_request_idx on public.material_request_receipts (request_id);

alter table public.material_request_receipts enable row level security;
revoke all on public.material_request_receipts from public, anon, authenticated;
grant select on public.material_request_receipts to authenticated;
grant insert (id, org_id, site_id, request_id, transaction_id)
  on public.material_request_receipts to authenticated;

create policy material_request_receipts_select on public.material_request_receipts
  for select to authenticated
  using (public.has_site_access(site_id));

-- The person who recorded the receipt links it, to an approved or sent request for the same
-- material at the same site.
create policy material_request_receipts_insert on public.material_request_receipts
  for insert to authenticated
  with check (
    linked_by = auth.uid()
    and public.can_record_on_site(site_id)
    and public.module_enabled(org_id, 'material_requests')
    and exists (select 1
                  from public.material_requests r
                  join public.material_transactions t on t.material_id = r.material_id and t.site_id = r.site_id
                 where r.id = material_request_receipts.request_id
                   and r.site_id = material_request_receipts.site_id
                   and r.status in ('approved', 'sent')
                   and t.id = material_request_receipts.transaction_id
                   and t.kind = 'receipt'
                   and t.recorded_by = auth.uid())
  );

create trigger material_request_receipts_block_mutation
  before update or delete on public.material_request_receipts
  for each row execute function public.block_party_mutation();
create trigger material_request_receipts_block_truncate
  before truncate on public.material_request_receipts
  for each statement execute function public.block_party_mutation();
create trigger material_request_receipts_audit
  after insert or update or delete on public.material_request_receipts
  for each row execute function public.write_audit();

create function public.sync_material_request_receipts(p_record_id uuid, p_payload jsonb)
returns public.sync_result
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_bad_field text;
  v_request   uuid;
  v_txn       uuid;
  v_site      uuid;
  v_org       uuid;
  v_status    text;
  v_existing  public.material_request_receipts;
begin
  select f.key into v_bad_field
    from (values ('request_id',     array['string']),
                 ('transaction_id', array['string'])) as f (key, types)
   where coalesce(jsonb_typeof(p_payload -> f.key), 'null') <> all (f.types)
   limit 1;
  if v_bad_field is not null then
    raise exception 'payload field % is missing or has the wrong type', v_bad_field
      using errcode = '22023';
  end if;

  v_request := (p_payload ->> 'request_id')::uuid;
  v_txn     := (p_payload ->> 'transaction_id')::uuid;

  select * into v_existing from public.material_request_receipts where id = p_record_id;
  if found then
    if (v_existing.linked_by, v_existing.request_id, v_existing.transaction_id)
       is distinct from (auth.uid(), v_request, v_txn) then
      raise exception 'receipt link % already holds other content', p_record_id using errcode = '23505';
    end if;
    return ('accepted', null)::public.sync_result;
  end if;

  select r.site_id, r.org_id, r.status into v_site, v_org, v_status
    from public.material_requests r where r.id = v_request;
  if not found then
    raise exception 'not permitted to link this request' using errcode = '42501';
  end if;
  if not public.module_enabled(v_org, 'material_requests') then
    raise exception 'material requests are switched off' using errcode = 'PS411';
  end if;
  if not exists (select 1 from public.material_transactions t where t.id = v_txn) then
    -- The phone sends the receipt before its link, so it is on its way.
    raise exception 'the receipt has not arrived yet' using errcode = '23503';
  end if;
  if v_status not in ('approved', 'sent') then
    raise exception 'this request takes no receipt' using errcode = '55000';
  end if;

  insert into public.material_request_receipts (id, org_id, site_id, request_id, transaction_id)
  values (p_record_id, v_org, v_site, v_request, v_txn);
  return ('accepted', null)::public.sync_result;
end;
$$;

revoke all on function public.sync_material_request_receipts(uuid, jsonb) from public, anon;
grant execute on function public.sync_material_request_receipts(uuid, jsonb) to authenticated;

-- ------------------------------------------------------------- 4. sync_push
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
    'parties', 'party_entries', 'payment_requests', 'money_photos',
    'material_request_photos', 'material_request_receipts'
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
        -- The owner has switched this add-on off (ADR-092 N5). The phone keeps the record and
        -- sends it again once the module is back on.
        when sqlstate 'PS411' then
          v_result := ('rejected', 'module_off');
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

-- ------------------------------------------- 5. a closed tenant's rows go too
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
  if exists (select 1 from storage.objects where bucket_id in ('report-photos', 'money-photos', 'material-request-photos')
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
  delete from public.contractor_payments where org_id = p_org_id;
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
  delete from public.labour_contractors where org_id = p_org_id;
  delete from public.daily_report_revisions where org_id = p_org_id;
  delete from public.report_photos where org_id = p_org_id;
  delete from public.daily_reports where org_id = p_org_id;
  delete from public.material_request_receipts where org_id = p_org_id;
  delete from public.material_request_photos where org_id = p_org_id;
  delete from public.material_requests where org_id = p_org_id;
  delete from public.material_transactions where org_id = p_org_id;
  delete from public.materials where org_id = p_org_id;
  delete from public.sites where org_id = p_org_id;
  delete from public.org_modules where org_id = p_org_id;
  delete from public.expense_heads where org_id = p_org_id;
  delete from public.organizations where id = p_org_id;

  update public.tenant_closures set purged_at = now() where org_id = p_org_id;
  perform set_config('alarsio.tenant_retention_purge', '', true);
  return true;
end
$$;
