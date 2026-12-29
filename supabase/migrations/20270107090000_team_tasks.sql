-- Team tasks (add-on 'team_tasks'). ADR-092 N2 and N5, issue #481. Owner: Manish.
--
--   tasks          a title at a site, for one person, due on a date. Changes once: marked done.
--   task_comments  append-only
--   task_photos    append-only, at most 10 per task, bytes in the private task-photos bucket
--   task_list      days late and the list bucket, on India's date
--
-- create_task, add_task_comment and complete_task are the only writers of the first two. The person
-- the task is for, and whoever manages the site, read and act on it.
-- sync_push and minimize_audit_snapshot are 20270106090000's with only the new names added, and so
-- is purge_closed_tenant.

-- ------------------------------------------------------------------- tables
create table public.tasks (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null,
  site_id     uuid not null,
  title       text not null check (title = btrim(title) and char_length(title) between 1 and 200),
  assignee_id uuid not null references auth.users (id),
  due_on      date not null,
  created_by  uuid not null references auth.users (id),
  created_at  timestamptz not null default now(),
  done_at     timestamptz,
  done_by     uuid references auth.users (id),

  constraint tasks_site_fk foreign key (site_id, org_id) references public.sites (id, org_id),
  constraint tasks_place_key unique (id, site_id, org_id),
  constraint tasks_done_consistent check ((done_at is null) = (done_by is null))
);
create index tasks_site_idx on public.tasks (site_id, due_on);
create index tasks_assignee_idx on public.tasks (assignee_id) where done_at is null;

create table public.task_comments (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null,
  site_id    uuid not null,
  task_id    uuid not null,
  body       text not null check (body = btrim(body) and char_length(body) between 1 and 1000),
  author_id  uuid not null references auth.users (id),
  created_at timestamptz not null default now(),

  constraint task_comments_task_fk foreign key (task_id, site_id, org_id)
    references public.tasks (id, site_id, org_id)
);
create index task_comments_task_idx on public.task_comments (task_id, created_at);

create table public.task_photos (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null,
  site_id      uuid not null,
  task_id      uuid not null,
  storage_path text not null unique,
  -- The same limits as the bucket below.
  size_bytes   integer not null check (size_bytes between 1 and 10485760),
  content_type text not null check (content_type in ('image/jpeg', 'image/png', 'image/webp')),
  uploaded_by  uuid not null default auth.uid() references auth.users (id),
  created_at   timestamptz not null default now(),

  constraint task_photos_task_fk foreign key (task_id, site_id, org_id)
    references public.tasks (id, site_id, org_id),
  -- <org>/<site>/<task>/<photo>.<ext>, so a file cannot be filed elsewhere.
  constraint task_photos_path_shape check (
    storage_path = org_id::text || '/' || site_id::text || '/' || task_id::text || '/' || id::text || '.'
                   || case content_type when 'image/jpeg' then 'jpg' when 'image/png' then 'png' else 'webp' end
  )
);
create index task_photos_task_idx on public.task_photos (task_id);

-- -------------------------------------------------------------- append-only
-- Refused even for the table owner. A task may change once, from open to done. Only the tenant
-- purge may delete.
create function public.block_task_mutation()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE' and auth.uid() is null then
    if public.tenant_retention_delete_allowed(old.org_id, 'purge') then return old; end if;
  end if;
  if tg_op = 'UPDATE' and tg_table_name = 'tasks' then
    if to_jsonb(old) ->> 'done_at' is null and to_jsonb(new) ->> 'done_at' is not null
       and to_jsonb(new) - 'done_at' - 'done_by' = to_jsonb(old) - 'done_at' - 'done_by' then
      return new;
    end if;
  end if;
  raise exception '% is append-only: % is not allowed', tg_table_name, tg_op using errcode = '42501';
end;
$$;
revoke all on function public.block_task_mutation() from public, anon, authenticated;

create trigger tasks_block_mutation before update or delete on public.tasks
  for each row execute function public.block_task_mutation();
create trigger tasks_block_truncate before truncate on public.tasks
  for each statement execute function public.block_task_mutation();
create trigger task_comments_block_mutation before update or delete on public.task_comments
  for each row execute function public.block_task_mutation();
create trigger task_comments_block_truncate before truncate on public.task_comments
  for each statement execute function public.block_task_mutation();
create trigger task_photos_block_mutation before update or delete on public.task_photos
  for each row execute function public.block_task_mutation();
create trigger task_photos_block_truncate before truncate on public.task_photos
  for each statement execute function public.block_task_mutation();

-- ---------------------------------------------------------------------- RLS
alter table public.tasks enable row level security;
alter table public.task_comments enable row level security;
alter table public.task_photos enable row level security;

revoke all on public.tasks, public.task_comments, public.task_photos from public, anon, authenticated;
grant select on public.tasks, public.task_comments, public.task_photos to authenticated;
grant insert (id, org_id, site_id, task_id, storage_path, size_bytes, content_type)
  on public.task_photos to authenticated;

create policy tasks_select on public.tasks
  for select to authenticated
  using (public.can_review_site(site_id) or (assignee_id = auth.uid() and public.has_site_access(site_id)));
-- A comment or a photo is read by whoever reads its task.
create policy task_comments_select on public.task_comments
  for select to authenticated
  using (exists (select 1 from public.tasks t where t.id = task_comments.task_id));
create policy task_photos_select on public.task_photos
  for select to authenticated
  using (exists (select 1 from public.tasks t where t.id = task_photos.task_id));
create policy task_photos_insert on public.task_photos
  for insert to authenticated
  with check (
    uploaded_by = auth.uid()
    and public.module_enabled(org_id, 'team_tasks')
    and exists (select 1 from public.tasks t where t.id = task_photos.task_id)
  );

create function public.task_photos_check_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.task_id::text, 0));
  if (select count(*) from public.task_photos p where p.task_id = new.task_id) > 10 then
    raise exception 'a task has at most 10 photos' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.task_photos_check_limit() from public, anon, authenticated;
create trigger task_photos_check_limit after insert on public.task_photos
  for each row execute function public.task_photos_check_limit();

create trigger tasks_audit after insert or update or delete on public.tasks
  for each row execute function public.write_audit();
create trigger task_comments_audit after insert or update or delete on public.task_comments
  for each row execute function public.write_audit();
create trigger task_photos_audit after insert or update or delete on public.task_photos
  for each row execute function public.write_audit();

-- ------------------------------------------------------------------- bucket
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('task-photos', 'task-photos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public             = false,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- No update or delete policy: no client can replace or remove a stored photo.
create policy task_photos_objects_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'task-photos'
    and exists (select 1 from public.task_photos p
                 where p.storage_path = storage.objects.name and p.uploaded_by = auth.uid())
  );
create policy task_photos_objects_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'task-photos'
    and exists (select 1 from public.task_photos p where p.storage_path = storage.objects.name)
  );

-- ---------------------------------------------------------- published reads
-- Days past the due date on India's calendar. A done task is not late.
create function public.task_days_late(p_due_on date, p_done_at timestamptz, p_now timestamptz default now())
returns integer
language sql
stable
set search_path = public
as $$
  select case when p_done_at is not null then 0
              else greatest((p_now at time zone 'Asia/Kolkata')::date - p_due_on, 0) end
$$;
revoke all on function public.task_days_late(date, timestamptz, timestamptz) from public, anon;
grant execute on function public.task_days_late(date, timestamptz, timestamptz) to authenticated;

create view public.task_list with (security_invoker = true) as
select t.id, t.org_id, t.site_id, t.title, t.assignee_id, t.due_on, t.created_by, t.created_at,
       t.done_at, t.done_by,
       public.task_days_late(t.due_on, t.done_at) as days_late,
       case when t.done_at is not null then 'done'
            when public.task_days_late(t.due_on, t.done_at) > 0 then 'overdue'
            when t.due_on = (now() at time zone 'Asia/Kolkata')::date then 'due_today'
            else 'upcoming' end as bucket
  from public.tasks t;
revoke all on public.task_list from public, anon, authenticated;
grant select on public.task_list to authenticated;

-- --------------------------------------------------------------- create_task
create function public.create_task(
  p_id          uuid,
  p_site_id     uuid,
  p_title       text,
  p_assignee_id uuid,
  p_due_on      date
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid    uuid := auth.uid();
  v_title  text := btrim(p_title);
  v_old    public.tasks%rowtype;
  v_org    uuid;
  v_status text;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_id is null or p_due_on is null or p_assignee_id is null
     or v_title is null or char_length(v_title) not between 1 and 200 then
    raise exception 'an id, a title of 1 to 200 characters, a person and a due date are required' using errcode = '22023';
  end if;

  -- The same task sent twice is one task.
  select * into v_old from public.tasks where id = p_id;
  if found and v_old.created_by = v_uid and v_old.site_id = p_site_id and v_old.title = v_title
     and v_old.assignee_id = p_assignee_id and v_old.due_on = p_due_on then
    return;
  end if;

  if p_site_id is null or not public.can_review_site(p_site_id) then
    raise exception 'only the owner or the site''s project manager creates tasks' using errcode = '42501';
  end if;
  if v_old.id is not null then
    raise exception 'task % already exists with different content', p_id using errcode = '23505';
  end if;

  select s.org_id, s.status into v_org, v_status from public.site_directory s where s.id = p_site_id;
  if not public.module_enabled(v_org, 'team_tasks') then
    raise exception 'team tasks are switched off' using errcode = 'PS411';
  end if;
  if v_status = 'archived' then
    raise exception 'site % is archived', p_site_id using errcode = '55000';
  end if;
  -- The person must be able to open the site: the owner, or someone assigned to it now.
  if not exists (
    select 1 from public.memberships m
     where m.org_id = v_org and m.user_id = p_assignee_id
       and (m.role = 'owner' or exists (
              select 1 from public.site_assignments a
               where a.site_id = p_site_id and a.user_id = m.user_id and a.unassigned_at is null))
  ) then
    raise exception 'that person is not on this site' using errcode = '22023';
  end if;

  insert into public.tasks (id, org_id, site_id, title, assignee_id, due_on, created_by)
  values (p_id, v_org, p_site_id, v_title, p_assignee_id, p_due_on, v_uid);

  if p_assignee_id <> v_uid then
    perform public.notify_users(array[p_assignee_id], 'New task',
      format('%s (due %s)', v_title, to_char(p_due_on, 'DD Mon')), 'task');
  end if;
end;
$$;
revoke all on function public.create_task(uuid, uuid, text, uuid, date) from public, anon;
grant execute on function public.create_task(uuid, uuid, text, uuid, date) to authenticated;

-- ---------------------------------------------------------- add_task_comment
create function public.add_task_comment(p_id uuid, p_task_id uuid, p_body text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid    uuid := auth.uid();
  v_body   text := btrim(p_body);
  v_old    public.task_comments%rowtype;
  v_task   public.tasks%rowtype;
  v_status text;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_id is null or v_body is null or char_length(v_body) not between 1 and 1000 then
    raise exception 'an id and a comment of 1 to 1000 characters are required' using errcode = '22023';
  end if;

  -- A replay of the caller's own comment is answered before any permission check.
  select * into v_old from public.task_comments where id = p_id;
  if found and v_old.author_id = v_uid and v_old.task_id = p_task_id and v_old.body = v_body then
    return;
  end if;

  select * into v_task from public.tasks where id = p_task_id;
  if not found
     or not (public.can_review_site(v_task.site_id)
             or (v_task.assignee_id = v_uid and public.has_site_access(v_task.site_id))) then
    raise exception 'not permitted to comment on this task' using errcode = '42501';
  end if;
  if v_old.id is not null then
    raise exception 'comment % already exists with different content', p_id using errcode = '23505';
  end if;
  if not public.module_enabled(v_task.org_id, 'team_tasks') then
    raise exception 'team tasks are switched off' using errcode = 'PS411';
  end if;
  select s.status into v_status from public.site_directory s where s.id = v_task.site_id;
  if v_status = 'archived' then
    raise exception 'site % is archived', v_task.site_id using errcode = '55000';
  end if;

  insert into public.task_comments (id, org_id, site_id, task_id, body, author_id)
  values (p_id, v_task.org_id, v_task.site_id, v_task.id, v_body, v_uid);
end;
$$;
revoke all on function public.add_task_comment(uuid, uuid, text) from public, anon;
grant execute on function public.add_task_comment(uuid, uuid, text) to authenticated;

-- ------------------------------------------------------------- complete_task
-- p_done_at is when the phone marked it, which may be long before it sends. It is kept between the
-- task's creation and now. A task already done stays as it was.
create function public.complete_task(p_task_id uuid, p_done_at timestamptz default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid    uuid := auth.uid();
  v_task   public.tasks%rowtype;
  v_status text;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  select * into v_task from public.tasks where id = p_task_id for update;
  if not found
     or not (public.can_review_site(v_task.site_id)
             or (v_task.assignee_id = v_uid and public.has_site_access(v_task.site_id))) then
    raise exception 'not permitted to mark this task done' using errcode = '42501';
  end if;
  if v_task.done_at is not null then
    return;
  end if;
  if not public.module_enabled(v_task.org_id, 'team_tasks') then
    raise exception 'team tasks are switched off' using errcode = 'PS411';
  end if;
  select s.status into v_status from public.site_directory s where s.id = v_task.site_id;
  if v_status = 'archived' then
    raise exception 'site % is archived', v_task.site_id using errcode = '55000';
  end if;

  update public.tasks
     set done_at = greatest(v_task.created_at, least(coalesce(p_done_at, now()), now())),
         done_by = v_uid
   where id = v_task.id;
end;
$$;
revoke all on function public.complete_task(uuid, timestamptz) from public, anon;
grant execute on function public.complete_task(uuid, timestamptz) to authenticated;

-- ------------------------------------------------------------ sync handlers
-- task_comments payload: task_id, body.
create function public.sync_task_comments(p_record_id uuid, p_payload jsonb)
returns public.sync_result
language plpgsql
security invoker
set search_path = public
as $$
begin
  if jsonb_typeof(p_payload -> 'task_id') is distinct from 'string'
     or jsonb_typeof(p_payload -> 'body') is distinct from 'string' then
    raise exception 'task_id and body are required' using errcode = '22023';
  end if;
  perform public.add_task_comment(p_record_id, (p_payload ->> 'task_id')::uuid, p_payload ->> 'body');
  return ('accepted', null)::public.sync_result;
end;
$$;
revoke all on function public.sync_task_comments(uuid, jsonb) from public, anon;
grant execute on function public.sync_task_comments(uuid, jsonb) to authenticated;

-- task_completions: the record id is the task's id. Payload: done_at.
create function public.sync_task_completions(p_record_id uuid, p_payload jsonb)
returns public.sync_result
language plpgsql
security invoker
set search_path = public
as $$
begin
  if jsonb_typeof(p_payload -> 'done_at') is distinct from 'string' then
    raise exception 'done_at is required' using errcode = '22023';
  end if;
  perform public.complete_task(p_record_id, (p_payload ->> 'done_at')::timestamptz);
  return ('accepted', null)::public.sync_result;
end;
$$;
revoke all on function public.sync_task_completions(uuid, jsonb) from public, anon;
grant execute on function public.sync_task_completions(uuid, jsonb) to authenticated;

-- task_photos payload: task_id, storage_path, size_bytes, content_type.
create function public.sync_task_photos(p_record_id uuid, p_payload jsonb)
returns public.sync_result
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_bad_field text;
  v_task      uuid;
  v_path      text;
  v_size      integer;
  v_type      text;
  v_site      uuid;
  v_org       uuid;
  v_existing  public.task_photos;
begin
  select f.key into v_bad_field
    from (values ('task_id',      array['string']),
                 ('storage_path', array['string']),
                 ('size_bytes',   array['number']),
                 ('content_type', array['string'])) as f (key, types)
   where coalesce(jsonb_typeof(p_payload -> f.key), 'null') <> all (f.types)
   limit 1;
  if v_bad_field is not null then
    raise exception 'payload field % is missing or has the wrong type', v_bad_field using errcode = '22023';
  end if;

  v_task := (p_payload ->> 'task_id')::uuid;
  v_path := p_payload ->> 'storage_path';
  v_size := (p_payload ->> 'size_bytes')::integer;
  v_type := p_payload ->> 'content_type';

  select * into v_existing from public.task_photos where id = p_record_id;
  if not found then
    -- Under the caller's RLS. Tasks are made on the web, so one the phone holds already exists:
    -- not seeing it means the caller lost it.
    select t.site_id, t.org_id into v_site, v_org from public.tasks t where t.id = v_task;
    if not found then
      raise exception 'not permitted to add this photo' using errcode = '42501';
    end if;
    if not public.module_enabled(v_org, 'team_tasks') then
      raise exception 'team tasks are switched off' using errcode = 'PS411';
    end if;

    insert into public.task_photos (id, org_id, site_id, task_id, storage_path, size_bytes, content_type)
    values (p_record_id, v_org, v_site, v_task, v_path, v_size, v_type)
    on conflict (id) do nothing;
    if found then
      return ('accepted', null)::public.sync_result;
    end if;
    -- Lost a race with the same id.
    select * into v_existing from public.task_photos where id = p_record_id;
  end if;

  if (v_existing.uploaded_by, v_existing.task_id, v_existing.storage_path, v_existing.size_bytes, v_existing.content_type)
     is distinct from (auth.uid(), v_task, v_path, v_size, v_type) then
    raise exception 'photo % already holds other content', p_record_id using errcode = '23505';
  end if;
  return ('accepted', null)::public.sync_result;
end;
$$;
revoke all on function public.sync_task_photos(uuid, jsonb) from public, anon;
grant execute on function public.sync_task_photos(uuid, jsonb) to authenticated;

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
    'material_request_photos', 'material_request_receipts', 'store_movements',
    'work_entries', 'work_entry_photos',
    'vehicle_days', 'fuel_movements',
    'task_comments', 'task_completions', 'task_photos'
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
      'geofence_radius_m', 'rate_paise', 'litres', 'meter_reading', 'latitude', 'longitude', 'check_in_lat', 'check_in_lng', 'check_out_lat', 'check_out_lng'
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
        'item_id', 'issue_id', 'subcontractor_id', 'work_order_id', 'entry_id', 'vehicle_id', 'task_id', 'assignee_id',
        'done_by')
      and value #>> '{}' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    ) or (
      key in ('created_at', 'updated_at', 'archived_at', 'assigned_at', 'unassigned_at', 'added_at', 'edited_at',
        'reviewed_at', 'submitted_at', 'accepted_at', 'revoked_at', 'requested_at', 'locked_at', 'reopened_at',
        'anonymized_at', 'check_in_at', 'check_out_at', 'expires_at', 'occurred_at', 'calculated_at',
        'consent_recorded_at', 'attendance_date', 'report_date', 'entry_date', 'work_date', 'occurred_on',
        'paid_on', 'start_date', 'end_date', 'due_on', 'effective_from', 'week_start', 'done_at')
      and value #>> '{}' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}(T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,6})?(Z|[+-][0-9]{2}:[0-9]{2})?)?$'
    ) or (
      key in ('status', 'approval_status', 'review_status', 'old_status', 'new_status', 'snapshot_status')
      and value #>> '{}' in ('draft', 'submitted', 'reviewed', 'rejected', 'pending', 'approved', 'open', 'locked',
        'planned', 'active', 'inactive', 'paused', 'completed', 'archived', 'present', 'absent', 'half_day', 'leave')
    ) or (key = 'role' and value #>> '{}' in ('owner', 'project_manager', 'supervisor', 'accountant'))
      or (key = 'pay_type' and value #>> '{}' in ('daily', 'hourly'))
      or (key = 'kind' and value #>> '{}' in ('opening', 'receipt', 'usage', 'adjustment',
        'add', 'issue', 'return', 'adjust', 'purchase'))
      or (key = 'ownership' and value #>> '{}' in ('own', 'rented'))
      or (key = 'rate_unit' and value #>> '{}' in ('day', 'hour'))
      or (key = 'meter' and value #>> '{}' in ('km', 'hour'))
      or (key = 'condition' and value #>> '{}' in ('good', 'damaged', 'lost'))
      or (key = 'category' and value #>> '{}' in ('received', 'wages', 'material', 'transport', 'food', 'other'))
      or (key = 'module' and value #>> '{}' in ('other_expenses', 'material_requests', 'subcontractors', 'store',
        'vehicles', 'team_tasks', 'company_invoice', 'employee_documents'))
    else false
  end
$$;

-- ----------------------------------------------- a closed tenant's tasks go too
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
  if exists (select 1 from storage.objects where bucket_id in ('report-photos', 'money-photos', 'material-request-photos',
    'work-entry-photos', 'task-photos')
    and name like p_org_id::text || '/%') then return false; end if;

  perform set_config('alarsio.tenant_retention_purge', p_org_id::text, true);

  delete from public.task_photos where org_id = p_org_id;
  delete from public.task_comments where org_id = p_org_id;
  delete from public.tasks where org_id = p_org_id;
  delete from public.attendance_corrections where org_id = p_org_id;
  delete from public.wage_adjustments where org_id = p_org_id;
  delete from public.wage_period_reopens where org_id = p_org_id;
  delete from public.wage_line_days where org_id = p_org_id;
  delete from public.wage_lines where org_id = p_org_id;
  delete from public.wage_periods where org_id = p_org_id;
  delete from public.worker_advances where org_id = p_org_id and reverses_id is not null;
  delete from public.worker_advances where org_id = p_org_id;
  delete from public.work_entry_photos where org_id = p_org_id;
  delete from public.work_entries where org_id = p_org_id and reverses_id is not null;
  delete from public.work_entries where org_id = p_org_id;
  delete from public.work_order_rates where org_id = p_org_id;
  delete from public.work_orders where org_id = p_org_id;
  delete from public.subcontractor_payments where org_id = p_org_id;
  delete from public.subcontractors where org_id = p_org_id;
  delete from public.fuel_movements where org_id = p_org_id and reverses_id is not null;
  delete from public.fuel_movements where org_id = p_org_id;
  delete from public.vehicle_days where org_id = p_org_id and reverses_id is not null;
  delete from public.vehicle_days where org_id = p_org_id;
  delete from public.vehicle_rates where org_id = p_org_id;
  delete from public.vehicles where org_id = p_org_id;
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
