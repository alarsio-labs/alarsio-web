-- Back-date limit, step 2 of 4 (#407, ADR-085 M5): the write paths call check_backdate_limit.
-- Owners: Sites (the helper), Attendance, Materials, Offline Sync and the cash book (Nikhil).
--
-- Each function below is its latest merged body with only the check added, in the place after
-- the replay answer and the permission checks, so a retry of an accepted record still succeeds
-- and a user who may not write still hears 42501 first. `create or replace` keeps the grants.
--
-- A record saved offline carries saved_on in its payload. sync_push puts it in a setting that
-- lasts for that one record, and the check reads it, so a late sync alone is not a refusal.
-- Online writes carry no stamp and are judged by the server's India date.

-- Sites: check_backdate_limit reads the phone's save date from a transaction-local setting when the
-- caller passes none. Same body as 20261222110000, plus that one line (ADR-085 M5, #407).
create or replace function public.check_backdate_limit(
  p_site_id     uuid,
  p_record_date date,
  p_saved_on    date default null
)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org_id uuid;
  v_limit  smallint;
  v_today  date := (now() at time zone 'Asia/Kolkata')::date;
  v_saved  date := coalesce(p_saved_on, nullif(current_setting('alarsio.saved_on', true), '')::date);
begin
  if p_record_date is null then
    return;
  end if;

  select s.org_id into v_org_id from public.sites s where s.id = p_site_id;
  if v_org_id is null or public.is_org_owner(v_org_id) then
    return;
  end if;

  select a.backdate_limit_days into v_limit
    from public.site_assignments a
   where a.site_id = p_site_id and a.user_id = auth.uid() and a.unassigned_at is null;
  if v_limit is null then
    return;
  end if;

  if v_saved is not null and (v_saved > v_today or v_saved < v_today - 7) then
    raise exception 'outside the edit window' using errcode = 'PS410';
  end if;
  if p_record_date < coalesce(v_saved, v_today) - v_limit then
    raise exception 'outside the edit window' using errcode = 'PS410';
  end if;
end;
$$;

-- Cash book: apply_cash_entry checks the back-date limit. Body of 20261216120000, plus the check.
create or replace function public.apply_cash_entry(
  p_id           uuid,
  p_site_id      uuid,
  p_entry_date   date,
  p_category     text,
  p_amount_paise bigint,
  p_note         text default null,
  p_reverses_id  uuid default null,
  p_source       text default 'site'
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
  v_existing public.cash_entries%rowtype;
  v_target   public.cash_entries%rowtype;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_id is null then
    raise exception 'a cash entry id is required' using errcode = '22023';
  end if;
  if p_source is null or p_source not in ('site', 'office') then
    raise exception 'source must be site or office' using errcode = '22023';
  end if;

  -- A replay of the caller's own record is answered before any permission check, so a
  -- phone that missed the answer still hears "done". Only the author's exact record
  -- matches, so it reveals nothing.
  select * into v_existing from public.cash_entries where id = p_id;
  if found and public.cash_entry_matches(v_existing, v_uid, p_site_id, p_entry_date,
                                         p_category, p_amount_paise, v_note, p_reverses_id, p_source) then
    return;
  end if;

  select d.org_id, d.status into v_org_id, v_status
    from public.site_directory d
   where d.id = p_site_id;
  if v_org_id is null
     or not ((public.can_view_wages(v_org_id) and public.has_site_access(p_site_id))
             or public.can_record_on_site(p_site_id)) then
    raise exception 'not permitted to record cash at this site' using errcode = '42501';
  end if;

  -- Money the office paid is recorded by the office: the owner, or an accountant of this site.
  if p_source = 'office'
     and not (public.can_view_wages(v_org_id) and public.has_site_access(p_site_id)) then
    raise exception 'only the owner or an accountant of this site can record an office entry'
      using errcode = '42501';
  end if;

  if v_existing.id is not null then
    raise exception 'cash entry % already exists with different content', p_id
      using errcode = '23505';
  end if;

  if v_status = 'archived' then
    raise exception 'site % is archived', p_site_id using errcode = '55000';
  end if;

  -- India is ahead of UTC, so the local "today" is at most UTC today + 1.
  if p_entry_date is null or p_entry_date > (now() at time zone 'utc')::date + 1 then
    raise exception 'entry_date is missing or in the future' using errcode = '22023';
  end if;

  -- ADR-085 M5: a back-dated entry or reversal is limited per user per site.
  perform public.check_backdate_limit(p_site_id, p_entry_date);

  if p_reverses_id is not null then
    -- A reversal cancels one entry of this site for its whole amount, on its day, in its
    -- category and with its tag. It cannot itself be cancelled.
    select * into v_target from public.cash_entries where id = p_reverses_id;
    if not found
       or v_target.site_id <> p_site_id
       or v_target.reverses_id is not null
       or v_target.entry_date <> p_entry_date
       or v_target.category <> p_category
       or v_target.amount_paise <> p_amount_paise
       or v_target.source <> p_source then
      raise exception 'cash entry % cannot be reversed this way', p_reverses_id
        using errcode = '23514';
    end if;
  end if;

  -- A second reversal of the same entry hits cash_entries_reverses_once (23505).
  insert into public.cash_entries
    (id, org_id, site_id, entry_date, category, amount_paise, note, reverses_id, source, recorded_by)
  values
    (p_id, v_org_id, p_site_id, p_entry_date, p_category, p_amount_paise, v_note, p_reverses_id, p_source, v_uid)
  on conflict (id) do nothing;

  if found then
    return;
  end if;

  -- Lost a race with the same id: a replay if it matches, a conflict if not.
  select * into v_existing from public.cash_entries where id = p_id;
  if not public.cash_entry_matches(v_existing, v_uid, p_site_id, p_entry_date,
                                   p_category, p_amount_paise, v_note, p_reverses_id, p_source) then
    raise exception 'cash entry % already exists with different content', p_id
      using errcode = '23505';
  end if;
end;
$$;

-- Worker advances: apply_worker_advance checks the back-date limit. Body of 20261129100000, plus the check.
create or replace function public.apply_worker_advance(
  p_id           uuid,
  p_site_id      uuid,
  p_worker_id    uuid,
  p_paid_on      date,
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
  v_existing public.worker_advances%rowtype;
  v_target   public.worker_advances%rowtype;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_id is null then
    raise exception 'an advance id is required' using errcode = '22023';
  end if;

  -- A replay of the caller's own record is answered before any permission check, so a
  -- phone that missed the answer still hears "done". Only the author's exact record
  -- matches, so it reveals nothing.
  select * into v_existing from public.worker_advances where id = p_id;
  if found and public.worker_advance_matches(v_existing, v_uid, p_site_id, p_worker_id,
                                             p_paid_on, p_amount_paise, v_note, p_reverses_id) then
    return;
  end if;

  select r.org_id into v_org_id
    from public.worker_roster r
   where r.worker_id = p_worker_id and r.site_id = p_site_id
   limit 1;
  if v_org_id is null
     or not ((public.can_view_wages(v_org_id) and public.has_site_access(p_site_id))
             or public.can_record_on_site(p_site_id)) then
    raise exception 'not permitted to record an advance for this worker' using errcode = '42501';
  end if;

  if v_existing.id is not null then
    raise exception 'advance % already exists with different content', p_id
      using errcode = '23505';
  end if;

  -- India is ahead of UTC, so the local "today" is at most UTC today + 1.
  if p_paid_on is null or p_paid_on > (now() at time zone 'utc')::date + 1 then
    raise exception 'paid_on is missing or in the future' using errcode = '22023';
  end if;

  -- ADR-085 M5: a back-dated advance or reversal is limited per user per site.
  perform public.check_backdate_limit(p_site_id, p_paid_on);

  if p_reverses_id is null then
    -- A new advance needs a worker rostered at the site on that date (ADR-021 D10).
    if not exists (
      select 1
        from public.worker_roster r
       where r.worker_id = p_worker_id
         and r.site_id = p_site_id
         and public.attendance_local_date(r.assigned_at) <= p_paid_on
         and (r.unassigned_at is null
              or public.attendance_local_date(r.unassigned_at) >= p_paid_on)
    ) then
      raise exception 'worker % was not rostered at site % on %', p_worker_id, p_site_id, p_paid_on
        using errcode = '23514';
    end if;
  else
    -- A reversal cancels one advance of this worker and site, for its whole amount and on
    -- its own day. It needs no roster check: a mistake can always be undone.
    select * into v_target from public.worker_advances where id = p_reverses_id;
    if not found
       or v_target.worker_id <> p_worker_id
       or v_target.site_id <> p_site_id
       or v_target.reverses_id is not null
       or v_target.amount_paise <> p_amount_paise
       or v_target.paid_on <> p_paid_on then
      raise exception 'advance % cannot be reversed this way', p_reverses_id
        using errcode = '23514';
    end if;
  end if;

  -- A second reversal of the same advance hits worker_advances_reverses_once (23505).
  insert into public.worker_advances
    (id, org_id, site_id, worker_id, paid_on, amount_paise, note, reverses_id, recorded_by)
  values
    (p_id, v_org_id, p_site_id, p_worker_id, p_paid_on, p_amount_paise, v_note, p_reverses_id, v_uid)
  on conflict (id) do nothing;

  if found then
    return;
  end if;

  -- Lost a race with the same id: a replay if it matches, a conflict if not.
  select * into v_existing from public.worker_advances where id = p_id;
  if not public.worker_advance_matches(v_existing, v_uid, p_site_id, p_worker_id,
                                       p_paid_on, p_amount_paise, v_note, p_reverses_id) then
    raise exception 'advance % already exists with different content', p_id
      using errcode = '23505';
  end if;
end;
$$;

-- Materials: apply_material_transaction checks the back-date limit. Body of 20261201100000, plus the check.
create or replace function public.apply_material_transaction(
  p_id          uuid,
  p_material_id uuid,
  p_kind        text,
  p_quantity    numeric,
  p_occurred_on date,
  p_reason      text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid      uuid := auth.uid();
  -- Rounded to the column's scale first, so a replay compares like with like.
  v_quantity numeric(12,3) := p_quantity;
  v_reason   text := nullif(btrim(p_reason), '');
  v_today    date := (now() at time zone 'utc')::date;
  v_site_id  uuid;
  v_org_id   uuid;
  v_existing public.material_transactions%rowtype;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_id is null then
    raise exception 'a transaction id is required' using errcode = '22023';
  end if;

  select * into v_existing from public.material_transactions where id = p_id;
  if found and public.material_transaction_matches(v_existing, v_uid, p_material_id,
                                                   p_kind, v_quantity, p_occurred_on, v_reason) then
    return;
  end if;

  select m.site_id, m.org_id into v_site_id, v_org_id
    from public.materials m
   where m.id = p_material_id;
  if not found or not public.can_record_on_site(v_site_id) then
    raise exception 'not permitted to record on this material' using errcode = '42501';
  end if;

  if v_existing.id is not null then
    raise exception 'transaction % already exists with different content', p_id
      using errcode = '23505';
  end if;

  -- India is ahead of UTC, so the local "today" is at most UTC today + 1.
  if p_occurred_on is null or p_occurred_on > v_today + 1 then
    raise exception 'occurred_on is missing or in the future' using errcode = '22023';
  end if;
  if p_occurred_on < v_today - 365 then
    raise exception 'occurred_on is more than 365 days ago' using errcode = '22023';
  end if;

  -- ADR-085 M5: a back-dated movement is limited per user per site.
  perform public.check_backdate_limit(v_site_id, p_occurred_on);

  if p_kind = 'opening'
     and exists (select 1 from public.material_transactions where material_id = p_material_id) then
    raise exception 'the opening balance must be the first entry of a material' using errcode = '22023';
  end if;

  insert into public.material_transactions
    (id, org_id, site_id, material_id, kind, quantity, reason, occurred_on, recorded_by)
  values
    (p_id, v_org_id, v_site_id, p_material_id, p_kind, v_quantity, v_reason, p_occurred_on, v_uid)
  on conflict (id) do nothing;

  if found then
    return;
  end if;

  -- Lost a race with the same id: a replay if it matches, a conflict if not.
  select * into v_existing from public.material_transactions where id = p_id;
  if not public.material_transaction_matches(v_existing, v_uid, p_material_id,
                                             p_kind, v_quantity, p_occurred_on, v_reason) then
    raise exception 'transaction % already exists with different content', p_id
      using errcode = '23505';
  end if;
end;
$$;

-- Attendance: sync_attendance_days checks the back-date limit. Body of 20261028110000, plus the check.
create or replace function public.sync_attendance_days(p_record_id uuid, p_payload jsonb)
returns public.sync_result
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_org_id    uuid;
  v_site_id   uuid;
  v_date      date;
  v_bad_field text;
  v_day       record;
begin
  -- 1. The payload. Each field has one JSON type; a value that does not cast raises 22P02.
  if jsonb_typeof(p_payload) is distinct from 'object' then
    raise exception 'the payload must be an object' using errcode = '22023';
  end if;

  select f.key into v_bad_field
    from (values ('org_id',          array['string']),
                 ('site_id',         array['string']),
                 ('attendance_date', array['string'])) as f (key, types)
   where coalesce(jsonb_typeof(p_payload -> f.key), 'null') <> all (f.types)
   limit 1;
  if v_bad_field is not null then
    raise exception 'payload field % is missing or has the wrong type', v_bad_field
      using errcode = '22023';
  end if;

  -- The date is YYYY-MM-DD and nothing else: the cast alone would take 'yesterday',
  -- 'today' or 'epoch' and read them on the server's clock, not the phone's.
  if (p_payload ->> 'attendance_date') !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'attendance_date must be YYYY-MM-DD' using errcode = '22P02';
  end if;

  v_org_id  := (p_payload ->> 'org_id')::uuid;
  v_site_id := (p_payload ->> 'site_id')::uuid;
  v_date    := (p_payload ->> 'attendance_date')::date;

  -- 2. A replay of the caller's own day, answered before any permission check.
  if public.attendance_day_matches(p_record_id, v_site_id, v_date) then
    return ('accepted', null)::public.sync_result;
  end if;

  -- 3. The day already under this id, under the caller's RLS.
  select d.site_id, d.attendance_date
    into v_day
    from public.attendance_days d
   where d.id = p_record_id;

  if found then
    if v_day.site_id <> v_site_id or v_day.attendance_date <> v_date then
      return ('conflict', 'different_day')::public.sync_result;
    end if;
    return ('accepted', null)::public.sync_result;
  end if;

  -- 4. A second phone opened the same site and date under its own id (ADR-021 D5).
  --    The day is there, approved or not, and this push changes nothing.
  if exists (select 1
               from public.attendance_days d
              where d.org_id = v_org_id
                and d.site_id = v_site_id
                and d.attendance_date = v_date)
     and public.can_record_on_site(v_site_id) then
    return ('accepted', null)::public.sync_result;
  end if;

  -- ADR-085 M5: opening a back-dated day is limited per user per site.
  perform public.check_backdate_limit(v_site_id, v_date);

  -- 5. Open the day. The policy checks the caller can record on the site, and the
  --    trigger keeps the date rule.
  begin
    insert into public.attendance_days (id, org_id, site_id, attendance_date)
    values (p_record_id, v_org_id, v_site_id, v_date);
  exception when foreign_key_violation then
    -- Sites never sync from a phone, so this is not a parent on its way: the
    -- site is not in that organisation. Retrying cannot help (ADR-033 D4).
    raise exception 'site % is not in organisation %', v_site_id, v_org_id
      using errcode = '22023';
  end;

  return ('accepted', null)::public.sync_result;
end;
$$;

-- Attendance: sync_attendance_entries checks the back-date limit. Body of 20261028120000, plus two checks.
create or replace function public.sync_attendance_entries(p_record_id uuid, p_payload jsonb)
returns public.sync_result
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_org_id     uuid;
  v_site_id    uuid;
  v_date       date;
  v_worker_id  uuid;
  v_status     text;
  v_overtime   numeric;
  v_note       text;
  v_bad_field  text;
  v_entry      record;
  v_rows       integer;
  v_constraint text;
begin
  -- 1. The payload. Each field has one JSON type; a value that does not cast raises 22P02.
  if jsonb_typeof(p_payload) is distinct from 'object' then
    raise exception 'the payload must be an object' using errcode = '22023';
  end if;

  select f.key into v_bad_field
    from (values ('org_id',          array['string']),
                 ('site_id',         array['string']),
                 ('attendance_date', array['string']),
                 ('worker_id',       array['string']),
                 ('status',          array['string']),
                 ('overtime_hours',  array['number']),
                 ('note',            array['string', 'null'])) as f (key, types)
   where coalesce(jsonb_typeof(p_payload -> f.key), 'null') <> all (f.types)
   limit 1;
  if v_bad_field is not null then
    raise exception 'payload field % is missing or has the wrong type', v_bad_field
      using errcode = '22023';
  end if;

  -- The date is YYYY-MM-DD and nothing else: the cast alone would take 'yesterday',
  -- 'today' or 'epoch' and read them on the server's clock, not the phone's.
  if (p_payload ->> 'attendance_date') !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'attendance_date must be YYYY-MM-DD' using errcode = '22P02';
  end if;

  v_org_id    := (p_payload ->> 'org_id')::uuid;
  v_site_id   := (p_payload ->> 'site_id')::uuid;
  v_date      := (p_payload ->> 'attendance_date')::date;
  v_worker_id := (p_payload ->> 'worker_id')::uuid;
  v_status    := p_payload ->> 'status';
  v_overtime  := (p_payload ->> 'overtime_hours')::numeric(4,2);
  v_note      := p_payload ->> 'note';

  -- 2. A replay of the caller's own entry, answered before any permission check.
  if public.attendance_entry_matches(p_record_id, v_site_id, v_date, v_worker_id,
                                     v_status, v_overtime, v_note) then
    return ('accepted', null)::public.sync_result;
  end if;

  -- 3. The same id, under the caller's RLS: compare, then edit.
  select e.site_id, e.attendance_date, e.worker_id, e.status, e.overtime_hours, e.note
    into v_entry
    from public.attendance_entries e
   where e.id = p_record_id;

  if found then
    if v_entry.site_id <> v_site_id
       or v_entry.attendance_date <> v_date
       or v_entry.worker_id <> v_worker_id then
      return ('conflict', 'different_entry')::public.sync_result;
    end if;
    if (v_entry.status, v_entry.overtime_hours, v_entry.note)
       is not distinct from (v_status, v_overtime, v_note) then
      return ('accepted', null)::public.sync_result;
    end if;

    -- ADR-085 M5: editing a back-dated entry is limited per user per site.
    perform public.check_backdate_limit(v_site_id, v_date);

    -- The policy matches only an entry on a site the caller can record on, on a day
    -- that is not approved.
    begin
      update public.attendance_entries
         set status         = v_status,
             overtime_hours = v_overtime,
             note           = v_note
       where id = p_record_id;
      get diagnostics v_rows = row_count;
    exception when sqlstate 'PS409' then
      return ('conflict', 'locked')::public.sync_result;
    end;

    if v_rows = 1 then
      return ('accepted', null)::public.sync_result;
    end if;
    -- 0 rows is never "accepted" (ADR-022 H4). An approved day is a lock, not a
    -- refusal: a stale phone cannot overwrite it (ADR-033 D6).
    if exists (select 1
                 from public.attendance_days d
                where d.site_id = v_site_id
                  and d.attendance_date = v_date
                  and d.status = 'approved') then
      return ('conflict', 'locked')::public.sync_result;
    end if;
    raise exception 'not permitted to change entry %', p_record_id using errcode = '42501';
  end if;

  -- 4. Another id for the same worker and day: a second phone (ADR-033 D3). Same
  --    values is nobody disagreeing; different values, the first writer wins.
  select e.status, e.overtime_hours, e.note
    into v_entry
    from public.attendance_entries e
   where e.site_id = v_site_id
     and e.attendance_date = v_date
     and e.worker_id = v_worker_id;

  if found and public.can_record_on_site(v_site_id) then
    if (v_entry.status, v_entry.overtime_hours, v_entry.note)
       is not distinct from (v_status, v_overtime, v_note) then
      return ('accepted', null)::public.sync_result;
    end if;
    return ('conflict', 'duplicate')::public.sync_result;
  end if;

  -- ADR-085 M5: a back-dated new entry is limited per user per site.
  perform public.check_backdate_limit(v_site_id, v_date);

  -- 5. A new entry. The roster trigger refuses a worker not on the site (23514) and the
  --    lock trigger a late entry on an approved day (PS409). Catching PS409 here rolls
  --    the insert back (ADR-033 D1).
  begin
    insert into public.attendance_entries
      (id, org_id, site_id, attendance_date, worker_id, status, overtime_hours, note)
    values
      (p_record_id, v_org_id, v_site_id, v_date, v_worker_id, v_status, v_overtime, v_note);
  exception
    when sqlstate 'PS409' then
      return ('conflict', 'locked')::public.sync_result;
    when foreign_key_violation then
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint = 'attendance_entries_worker_fk' then
        -- Workers never sync from a phone, so this is not a parent on its way: the
        -- worker is not in that organisation. Retrying cannot help (ADR-033 D4).
        raise exception 'worker % is not in organisation %', v_worker_id, v_org_id
          using errcode = '22023';
      end if;
      -- The day can still arrive later in the same outbox: retryable.
      raise;
  end;

  return ('accepted', null)::public.sync_result;
end;
$$;

-- Attendance: sync_attendance_corrections checks the back-date limit. Body of 20261028130000, plus the check.
create or replace function public.sync_attendance_corrections(p_record_id uuid, p_payload jsonb)
returns public.sync_result
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_org_id     uuid;
  v_site_id    uuid;
  v_date       date;
  v_worker_id  uuid;
  v_status     text;
  v_overtime   numeric;
  v_note       text;
  v_reason     text;
  v_bad_field  text;
  v_constraint text;
begin
  -- 1. The payload. Each field has one JSON type; a value that does not cast raises 22P02.
  if jsonb_typeof(p_payload) is distinct from 'object' then
    raise exception 'the payload must be an object' using errcode = '22023';
  end if;

  select f.key into v_bad_field
    from (values ('org_id',             array['string']),
                 ('site_id',            array['string']),
                 ('attendance_date',    array['string']),
                 ('worker_id',          array['string']),
                 ('new_status',         array['string']),
                 ('new_overtime_hours', array['number']),
                 ('new_note',           array['string', 'null']),
                 ('reason',             array['string'])) as f (key, types)
   where coalesce(jsonb_typeof(p_payload -> f.key), 'null') <> all (f.types)
   limit 1;
  if v_bad_field is not null then
    raise exception 'payload field % is missing or has the wrong type', v_bad_field
      using errcode = '22023';
  end if;

  -- The date is YYYY-MM-DD and nothing else: the cast alone would take 'yesterday',
  -- 'today' or 'epoch' and read them on the server's clock, not the phone's.
  if (p_payload ->> 'attendance_date') !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'attendance_date must be YYYY-MM-DD' using errcode = '22P02';
  end if;

  v_org_id    := (p_payload ->> 'org_id')::uuid;
  v_site_id   := (p_payload ->> 'site_id')::uuid;
  v_date      := (p_payload ->> 'attendance_date')::date;
  v_worker_id := (p_payload ->> 'worker_id')::uuid;
  v_status    := p_payload ->> 'new_status';
  v_overtime  := (p_payload ->> 'new_overtime_hours')::numeric(4,2);
  v_note      := p_payload ->> 'new_note';
  v_reason    := p_payload ->> 'reason';

  -- 2. A replay of the caller's own correction, answered before any permission check,
  --    whatever its review status.
  if public.attendance_correction_matches(p_record_id, v_site_id, v_date, v_worker_id,
                                          v_status, v_overtime, v_note, v_reason) then
    return ('accepted', null)::public.sync_result;
  end if;

  -- 3. This id already holds another correction the caller can see. A correction is
  --    never changed from a phone, so this is a conflict, not an update.
  if exists (select 1 from public.attendance_corrections c where c.id = p_record_id) then
    return ('conflict', 'different_correction')::public.sync_result;
  end if;

  -- ADR-085 M5: a correction of a back-dated entry is limited per user per site.
  perform public.check_backdate_limit(v_site_id, v_date);

  -- 4. Insert under the caller's RLS. The stamp trigger refuses a caller who may not
  --    record on the site (42501), an entry not there yet (23503) and a day that is
  --    not approved (55000), and stamps the old values.
  begin
    insert into public.attendance_corrections
      (id, org_id, site_id, attendance_date, worker_id,
       new_status, new_overtime_hours, new_note, reason)
    values
      (p_record_id, v_org_id, v_site_id, v_date, v_worker_id,
       v_status, v_overtime, v_note, v_reason);
  exception
    when sqlstate 'PS409' then
      -- ADR-033 D1: sync_push does not map PS409 yet. Nothing raises it on this table
      -- today; the catch is defensive and goes once the router clause lands.
      return ('conflict', 'locked')::public.sync_result;
    when foreign_key_violation then
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint = 'attendance_corrections_site_fk' then
        -- Sites never sync from a phone, so this is not a parent on its way: the
        -- site is not in that organisation. Retrying cannot help (ADR-033 D4).
        raise exception 'site % is not in organisation %', v_site_id, v_org_id
          using errcode = '22023';
      end if;
      -- The entry has not synced yet. It can arrive later in the same outbox, so
      -- sync_push answers missing_parent and the phone retries.
      raise;
  end;

  return ('accepted', null)::public.sync_result;
end;
$$;

-- Attendance: mark_all_present checks the back-date limit. Body of 20261205142000, plus the check.
create or replace function public.mark_all_present(p_site_id uuid, p_attendance_date date)
returns integer language plpgsql security invoker
set search_path = public
as $$
declare
  v_org_id uuid;
  v_created integer;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_site_id is null or p_attendance_date is null then
    raise exception 'a site and a date are required' using errcode = '22023';
  end if;
  if not public.can_record_on_site(p_site_id) then
    raise exception 'not permitted to record on this site' using errcode = '42501';
  end if;
  select g.org_id into v_org_id from public.site_geofence g where g.id = p_site_id;
  if not found then
    raise exception 'not permitted to record on this site' using errcode = '42501';
  end if;

  -- ADR-085 M5: marking a back-dated day is limited per user per site.
  perform public.check_backdate_limit(p_site_id, p_attendance_date);

  insert into public.attendance_days (org_id, site_id, attendance_date)
  values (v_org_id, p_site_id, p_attendance_date)
  on conflict (site_id, attendance_date) do nothing;

  insert into public.attendance_entries
    (id, org_id, site_id, attendance_date, worker_id, status, overtime_hours)
  select gen_random_uuid(), v_org_id, p_site_id, p_attendance_date, roster.worker_id, 'present', 0
    from public.active_worker_ids_for_capture(p_site_id, p_attendance_date) as roster(worker_id)
  on conflict (site_id, attendance_date, worker_id) do nothing;

  get diagnostics v_created = row_count;
  return v_created;
end;
$$;

-- Offline Sync: sync_push is 20261129130000 with three changes: it checks the shape of the phone's
-- saved_on, hands it to the back-date check for the one record, and maps PS410 to outside_edit_window.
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
    'material_transactions', 'worker_advances', 'cash_entries', 'material_requests'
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
