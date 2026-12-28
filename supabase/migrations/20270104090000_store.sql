-- Store: tools and small machinery, per site. An add-on (ADR-092, key 'store'). Issue #479.
-- Owner: Manish.
--
--   store_items           what a site's store holds, with a minimum quantity
--   store_movements       append-only: add, issue, return, adjust. Stock is derived, never stored
--   apply_store_movement  the one writer of movements
--   sync_store_movements  the phone's offline issue and return
--   store_stock, store_out  published reads: stock per item, and what is out with whom
--
-- Every write path asks module_enabled; reads do not. minimize_audit_snapshot and purge_closed_tenant
-- are 20270103100000 and sync_push is 20270102090000, each with only the new names added.

create table public.store_items (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null,
  site_id      uuid not null,
  name         text not null check (name = btrim(name) and char_length(name) between 1 and 80),
  min_quantity integer not null default 0 check (min_quantity between 0 and 100000),
  created_by   uuid not null default auth.uid() references auth.users (id),
  created_at   timestamptz not null default now(),
  constraint store_items_site_fk foreign key (site_id, org_id) references public.sites (id, org_id),
  constraint store_items_key unique (id, site_id, org_id)
);
create unique index store_items_site_name_idx on public.store_items (site_id, lower(name));

create table public.store_movements (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null,
  site_id     uuid not null,
  item_id     uuid not null,
  kind        text not null check (kind in ('add', 'issue', 'return', 'adjust')),
  quantity    integer not null check (quantity <> 0 and quantity between -100000 and 100000),
  -- An issue names who took it: a worker on the roster, or a typed name. The name is kept as written.
  worker_id   uuid,
  holder_name text check (holder_name is null or (holder_name = btrim(holder_name) and char_length(holder_name) between 1 and 120)),
  due_on      date,
  -- A return names its issue and the state the item came back in.
  issue_id    uuid references public.store_movements (id),
  condition   text check (condition in ('good', 'damaged', 'lost')),
  note        text check (note is null or (note = btrim(note) and char_length(note) between 1 and 300)),
  occurred_on date not null,
  recorded_by uuid not null references auth.users (id),
  created_at  timestamptz not null default now(),

  constraint store_movements_item_fk foreign key (item_id, site_id, org_id)
    references public.store_items (id, site_id, org_id),
  constraint store_movements_worker_fk foreign key (worker_id, org_id) references public.workers (id, org_id),
  constraint store_movements_sign check (kind = 'adjust' or quantity > 0),
  constraint store_movements_issue check ((kind = 'issue') = (holder_name is not null)
    and (kind = 'issue' or (worker_id is null and due_on is null))
    and (due_on is null or due_on >= occurred_on)),
  constraint store_movements_return check ((kind = 'return') = (issue_id is not null)
    and (kind = 'return') = (condition is not null))
);
create index store_movements_item_idx on public.store_movements (item_id);
create index store_movements_issue_idx on public.store_movements (issue_id) where issue_id is not null;
create index store_movements_site_idx on public.store_movements (site_id, occurred_on);

create function public.block_store_movement_mutation()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE' and auth.uid() is null then
    if public.tenant_retention_delete_allowed(old.org_id, 'purge') then return old; end if;
  end if;
  raise exception 'store_movements is append-only: % is not allowed', tg_op using errcode = '42501';
end;
$$;
revoke all on function public.block_store_movement_mutation() from public, anon, authenticated;
create trigger store_movements_block_mutation
  before update or delete on public.store_movements
  for each row execute function public.block_store_movement_mutation();
create trigger store_movements_block_truncate
  before truncate on public.store_movements
  for each statement execute function public.block_store_movement_mutation();

alter table public.store_items enable row level security;
alter table public.store_movements enable row level security;
revoke all on public.store_items, public.store_movements from public, anon, authenticated;
grant select on public.store_items, public.store_movements to authenticated;
grant insert (org_id, site_id, name, min_quantity) on public.store_items to authenticated;
grant update (name, min_quantity) on public.store_items to authenticated;

create policy store_items_select on public.store_items
  for select to authenticated using (public.has_site_access(site_id));
create policy store_items_insert on public.store_items
  for insert to authenticated
  with check (created_by = auth.uid() and public.can_review_site(site_id) and public.module_enabled(org_id, 'store'));
create policy store_items_update on public.store_items
  for update to authenticated
  using (public.can_review_site(site_id) and public.module_enabled(org_id, 'store'))
  with check (public.can_review_site(site_id) and public.module_enabled(org_id, 'store'));
create policy store_movements_select on public.store_movements
  for select to authenticated using (public.has_site_access(site_id));

create trigger store_items_audit
  after insert or update or delete on public.store_items
  for each row execute function public.write_audit();
create trigger store_movements_audit
  after insert or update or delete on public.store_movements
  for each row execute function public.write_audit();

-- ----------------------------------------------------------- published reads
create view public.store_out with (security_invoker = true) as
select i.id as issue_id, i.org_id, i.site_id, i.item_id, t.name as item_name, i.worker_id, i.holder_name,
       i.occurred_on as issued_on, i.due_on,
       (i.quantity - coalesce(sum(r.quantity), 0))::integer as out_quantity
  from public.store_movements i
  join public.store_items t on t.id = i.item_id
  left join public.store_movements r on r.issue_id = i.id
 where i.kind = 'issue'
 group by i.id, t.name
having i.quantity > coalesce(sum(r.quantity), 0);

-- A lost item is no longer out, and does not come back to the shelf.
create view public.store_stock with (security_invoker = true) as
select t.id as item_id, t.org_id, t.site_id, t.name, t.min_quantity,
       s.in_stock, s.out_quantity, s.in_stock < t.min_quantity as low
  from public.store_items t
  cross join lateral (
    select coalesce(sum(case
             when m.kind in ('add', 'adjust') then m.quantity
             when m.kind = 'issue' then -m.quantity
             when m.condition <> 'lost' then m.quantity
             else 0 end), 0)::integer as in_stock,
           coalesce(sum(case m.kind when 'issue' then m.quantity when 'return' then -m.quantity else 0 end), 0)::integer
             as out_quantity
      from public.store_movements m
     where m.item_id = t.id
  ) s;

revoke all on public.store_out, public.store_stock from public, anon, authenticated;
grant select on public.store_out, public.store_stock to authenticated;

-- ------------------------------------------------------- apply_store_movement
create function public.apply_store_movement(
  p_id          uuid,
  p_item_id     uuid,
  p_kind        text,
  p_quantity    integer,
  p_occurred_on date,
  p_holder_name text default null,
  p_worker_id   uuid default null,
  p_due_on      date default null,
  p_issue_id    uuid default null,
  p_condition   text default null,
  p_note        text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid    uuid := auth.uid();
  v_holder text := nullif(btrim(p_holder_name), '');
  v_note   text := nullif(btrim(p_note), '');
  v_today  date := (now() at time zone 'utc')::date;
  v_item   public.store_items%rowtype;
  v_issue  public.store_movements%rowtype;
  v_old    public.store_movements%rowtype;
  v_out    integer;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_id is null or p_quantity is null or p_kind is null or p_kind not in ('add', 'issue', 'return', 'adjust') then
    raise exception 'an id, a kind and a quantity are required' using errcode = '22023';
  end if;

  select * into v_item from public.store_items where id = p_item_id;
  -- Setting up stock is the manager's; handing out and taking back is the site recorder's.
  if not found
     or not (case when p_kind in ('add', 'adjust') then public.can_review_site(v_item.site_id)
                  else public.can_record_on_site(v_item.site_id) end) then
    raise exception 'not permitted to record on this item' using errcode = '42501';
  end if;

  select * into v_old from public.store_movements where id = p_id;
  if found then
    if v_old.recorded_by = v_uid and v_old.item_id = p_item_id and v_old.kind = p_kind
       and v_old.quantity = p_quantity and v_old.occurred_on = p_occurred_on
       and v_old.holder_name is not distinct from v_holder and v_old.worker_id is not distinct from p_worker_id
       and v_old.due_on is not distinct from p_due_on and v_old.issue_id is not distinct from p_issue_id
       and v_old.condition is not distinct from p_condition and v_old.note is not distinct from v_note then
      return;
    end if;
    raise exception 'movement % already exists with different content', p_id using errcode = '23505';
  end if;

  -- After the replay check, so a record the server already holds is still accepted.
  if not public.module_enabled(v_item.org_id, 'store') then
    raise exception 'the store is switched off' using errcode = 'PS411';
  end if;

  if p_occurred_on is null or p_occurred_on > v_today + 1 or p_occurred_on < v_today - 365 then
    raise exception 'occurred_on is missing, in the future or over 365 days ago' using errcode = '22023';
  end if;
  perform public.check_backdate_limit(v_item.site_id, p_occurred_on);

  if p_kind = 'return' then
    -- One return at a time per issue, so two cannot both take the last item.
    perform pg_advisory_xact_lock(hashtextextended('store_issue:' || p_issue_id::text, 0));
    select * into v_issue from public.store_movements where id = p_issue_id and kind = 'issue';
    if not found then
      raise exception 'the issue is not on the server yet' using errcode = '23503';
    end if;
    if v_issue.item_id <> v_item.id then
      raise exception 'that issue is of another item' using errcode = '22023';
    end if;
    select v_issue.quantity - coalesce(sum(quantity), 0) into v_out
      from public.store_movements where issue_id = p_issue_id;
    if p_quantity > v_out then
      raise exception 'more than is out' using errcode = '22023';
    end if;
  end if;

  insert into public.store_movements
    (id, org_id, site_id, item_id, kind, quantity, worker_id, holder_name, due_on, issue_id, condition,
     note, occurred_on, recorded_by)
  values
    (p_id, v_item.org_id, v_item.site_id, v_item.id, p_kind, p_quantity, p_worker_id, v_holder, p_due_on,
     p_issue_id, p_condition, v_note, p_occurred_on, v_uid);
end;
$$;
revoke all on function public.apply_store_movement(uuid, uuid, text, integer, date, text, uuid, date, uuid, text, text) from public, anon;
grant execute on function public.apply_store_movement(uuid, uuid, text, integer, date, text, uuid, date, uuid, text, text) to authenticated;

-- ------------------------------------------------------- sync_store_movements
create function public.sync_store_movements(p_record_id uuid, p_payload jsonb)
returns public.sync_result
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_bad_field text;
begin
  select f.key into v_bad_field
    from (values ('item_id',     array['string']),
                 ('kind',        array['string']),
                 ('quantity',    array['number']),
                 ('occurred_on', array['string']),
                 ('holder_name', array['string', 'null']),
                 ('worker_id',   array['string', 'null']),
                 ('due_on',      array['string', 'null']),
                 ('issue_id',    array['string', 'null']),
                 ('condition',   array['string', 'null']),
                 ('note',        array['string', 'null'])) as f (key, types)
   where coalesce(jsonb_typeof(p_payload -> f.key), 'null') <> all (f.types)
   limit 1;
  if v_bad_field is not null then
    raise exception 'payload field % is missing or has the wrong type', v_bad_field using errcode = '22023';
  end if;
  -- The phone only hands out and takes back; whole items only.
  if p_payload ->> 'kind' not in ('issue', 'return') or (p_payload ->> 'quantity') !~ '^[0-9]{1,6}$' then
    raise exception 'not a store record a phone sends' using errcode = '22023';
  end if;

  perform public.apply_store_movement(
    p_record_id, (p_payload ->> 'item_id')::uuid, p_payload ->> 'kind', (p_payload ->> 'quantity')::integer,
    (p_payload ->> 'occurred_on')::date, p_payload ->> 'holder_name', (p_payload ->> 'worker_id')::uuid,
    (p_payload ->> 'due_on')::date, (p_payload ->> 'issue_id')::uuid, p_payload ->> 'condition', p_payload ->> 'note');
  return ('accepted', null)::public.sync_result;
end;
$$;
revoke all on function public.sync_store_movements(uuid, jsonb) from public, anon;
grant execute on function public.sync_store_movements(uuid, jsonb) to authenticated;

-- ----------------------------------------------------------- the phone's push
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
    'material_request_photos', 'material_request_receipts', 'store_movements'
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

-- ------------------------------------------- audit fields and a closed tenant
create or replace function public.minimize_audit_snapshot(p_row jsonb)
returns jsonb
language sql
immutable
strict
set search_path = pg_catalog
as $$
  select coalesce(jsonb_object_agg(key, case
    when key in ('latitude', 'longitude', 'check_in_lat', 'check_in_lng', 'check_out_lat', 'check_out_lng')
      then to_jsonb(round((value #>> '{}')::numeric, 2))
    else value
  end), '{}'::jsonb)
  from jsonb_each(case when jsonb_typeof(p_row) = 'object' then p_row else '{}'::jsonb end)
  where case jsonb_typeof(value)
    when 'number' then key in (
      'amount', 'amount_difference', 'amount_paise', 'day_amount', 'headcount', 'no_rate_days',
      'quantity', 'rate', 'rate_from', 'rate_to', 'pay_amount', 'overtime_amount', 'payable_days',
      'payable_overtime_hours', 'overtime_hours', 'current_overtime_hours', 'new_overtime_hours',
      'old_overtime_hours', 'snapshot_overtime_hours', 'backdate_limit_days', 'size_bytes', 'revision_no', 'low_stock_threshold', 'min_quantity',
      'geofence_radius_m', 'latitude', 'longitude', 'check_in_lat', 'check_in_lng', 'check_out_lat', 'check_out_lng'
    )
    when 'boolean' then key in (
      'check_in_outside_geofence', 'check_out_outside_geofence', 'safety_incident', 'serious_blocker',
      'hide_amounts', 'enabled'
    )
    when 'string' then (
      key in ('id', 'org_id', 'site_id', 'worker_id', 'user_id', 'report_id', 'period_id', 'material_id', 'reverses_id',
        'actor_id', 'author_id', 'created_by', 'archived_by', 'assigned_by', 'unassigned_by', 'edited_by',
        'recorded_by', 'reviewed_by', 'submitted_by', 'accepted_by', 'revoked_by', 'uploaded_by',
        'requested_by', 'locked_by', 'reopened_by', 'proposed_by', 'consent_recorded_by',
        'parent_id', 'party_id', 'to_site_id', 'to_material_id', 'out_transaction_id', 'in_transaction_id',
        'item_id', 'issue_id')
      and value #>> '{}' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    ) or (
      key in ('created_at', 'updated_at', 'archived_at', 'assigned_at', 'unassigned_at', 'added_at', 'edited_at',
        'reviewed_at', 'submitted_at', 'accepted_at', 'revoked_at', 'requested_at', 'locked_at', 'reopened_at',
        'anonymized_at', 'check_in_at', 'check_out_at', 'expires_at', 'occurred_at', 'calculated_at',
        'consent_recorded_at', 'attendance_date', 'report_date', 'entry_date', 'work_date', 'occurred_on',
        'paid_on', 'start_date', 'end_date', 'due_on', 'effective_from', 'week_start')
      and value #>> '{}' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}(T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,6})?(Z|[+-][0-9]{2}:[0-9]{2})?)?$'
    ) or (
      key in ('status', 'approval_status', 'review_status', 'old_status', 'new_status', 'snapshot_status')
      and value #>> '{}' in ('draft', 'submitted', 'reviewed', 'rejected', 'pending', 'approved', 'open', 'locked',
        'planned', 'active', 'inactive', 'paused', 'completed', 'archived', 'present', 'absent', 'half_day', 'leave')
    ) or (key = 'role' and value #>> '{}' in ('owner', 'project_manager', 'supervisor', 'accountant'))
      or (key = 'pay_type' and value #>> '{}' in ('daily', 'hourly'))
      or (key = 'kind' and value #>> '{}' in ('opening', 'receipt', 'usage', 'adjustment',
        'add', 'issue', 'return', 'adjust'))
      or (key = 'condition' and value #>> '{}' in ('good', 'damaged', 'lost'))
      or (key = 'category' and value #>> '{}' in ('received', 'wages', 'material', 'transport', 'food', 'other'))
      or (key = 'module' and value #>> '{}' in ('other_expenses', 'material_requests', 'subcontractors', 'store',
        'vehicles', 'team_tasks', 'company_invoice', 'employee_documents'))
    else false
  end
$$;

-- ------------------------------------------------- a closed tenant's vouchers go too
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
  delete from public.store_movements where org_id = p_org_id;
  delete from public.store_items where org_id = p_org_id;
  delete from public.workers where org_id = p_org_id;
  delete from public.labour_contractors where org_id = p_org_id;
  delete from public.daily_report_revisions where org_id = p_org_id;
  delete from public.report_photos where org_id = p_org_id;
  delete from public.daily_reports where org_id = p_org_id;
  delete from public.material_request_receipts where org_id = p_org_id;
  delete from public.material_request_photos where org_id = p_org_id;
  delete from public.material_requests where org_id = p_org_id;
  delete from public.material_vouchers where org_id = p_org_id;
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
