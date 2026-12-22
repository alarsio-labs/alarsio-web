-- Daily Reporting: work items with a target, and the quantity done on each daily report.
-- Owner: Anuradha. Issue #436, ADR-085 M7, ADR-086.
--
-- The quantities live on the report (work_quantities: item id -> number), so the rules a report
-- already has cover them: a reason after submit, the old values in a revision, reviewed is final.

-- ------------------------------------------------------------ work items

create table public.site_work_items (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null,
  site_id         uuid not null,
  name            text not null check (name = btrim(name) and char_length(name) between 1 and 120),
  -- Fixed once set: there is no update grant, so old quantities never change meaning.
  unit            text not null check (unit = btrim(unit) and char_length(unit) between 1 and 20),
  target_quantity numeric(12, 3) not null check (target_quantity > 0),
  start_date      date not null,
  end_date        date not null,
  closed          boolean not null default false,
  created_by      uuid not null default auth.uid() references auth.users (id),
  created_at      timestamptz not null default now(),
  constraint site_work_items_dates check (end_date >= start_date),
  -- Cascade so tenant retention, the only delete of a site, needs no change.
  constraint site_work_items_site_fk foreign key (site_id, org_id)
    references public.sites (id, org_id) on delete cascade
);

create index site_work_items_site_idx on public.site_work_items (site_id);
create index site_work_items_org_idx on public.site_work_items (org_id);
create index site_work_items_created_by_idx on public.site_work_items (created_by);

alter table public.site_work_items enable row level security;

revoke all on public.site_work_items from public, anon, authenticated;
grant select on public.site_work_items to authenticated;
grant insert (id, org_id, site_id, name, unit, target_quantity, start_date, end_date)
  on public.site_work_items to authenticated;
grant update (name, target_quantity, start_date, end_date, closed)
  on public.site_work_items to authenticated;

create policy site_work_items_select on public.site_work_items
  for select to authenticated
  using (public.has_site_access(site_id));

-- The owner, or a project manager of the site. An archived site is read-only.
create policy site_work_items_insert on public.site_work_items
  for insert to authenticated
  with check (
    public.can_manage_site(site_id)
    and exists (select 1 from public.site_directory d where d.id = site_id and d.status <> 'archived')
  );

create policy site_work_items_update on public.site_work_items
  for update to authenticated
  using (
    public.can_manage_site(site_id)
    and exists (select 1 from public.site_directory d where d.id = site_id and d.status <> 'archived')
  )
  with check (public.can_manage_site(site_id));

create trigger site_work_items_audit
  after insert or update or delete on public.site_work_items
  for each row execute function public.write_audit();

-- ------------------------------------------------- quantities on a report

alter table public.daily_reports
  add column work_quantities jsonb not null default '{}'
  constraint daily_reports_work_is_object check (jsonb_typeof(work_quantities) = 'object');
-- Null on a revision made before this column existed.
alter table public.daily_report_revisions add column work_quantities jsonb;

grant insert (work_quantities), update (work_quantities) on public.daily_reports to authenticated;

create function public.daily_reports_check_work()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if exists (
    select 1
    from jsonb_each(new.work_quantities) as q
    where case when jsonb_typeof(q.value) = 'number'
               then q.value::numeric not between 0 and 1000000000
               else true end
       or not exists (select 1 from public.site_work_items w
                       where w.id::text = q.key and w.site_id = new.site_id)
  ) then
    raise exception 'work quantities must be 0 or more, for work items of this site'
      using errcode = '22023';
  end if;
  return new;
end;
$$;

revoke all on function public.daily_reports_check_work() from public, anon, authenticated;

-- After, not before: RLS refuses a caller who may not write before the items, hidden from them too,
-- are looked up, so they hear "permission denied" and not "invalid input".
create trigger daily_reports_check_work
  after insert or update of work_quantities on public.daily_reports
  for each row execute function public.daily_reports_check_work();

-- The guard of 20261101100000, now counting work_quantities as report content.
create or replace function public.daily_reports_guard_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_content_changed boolean;
  v_resubmit        boolean;
  v_next_no         integer;
begin
  if new.id          is distinct from old.id
  or new.org_id      is distinct from old.org_id
  or new.site_id     is distinct from old.site_id
  or new.report_date is distinct from old.report_date
  or new.author_id   is distinct from old.author_id
  or new.created_at  is distinct from old.created_at then
    raise exception 'a report''s id, organisation, site, date and author cannot change'
      using errcode = '42501';
  end if;

  -- D5 of ADR-013: a reviewed report is final, so a stale phone cannot overwrite it.
  if old.status = 'reviewed' then
    raise exception 'report % is reviewed and cannot be changed', old.id
      using errcode = '55000';
  end if;

  if old.status in ('submitted', 'rejected') and new.status = 'draft' then
    raise exception 'a submitted report cannot go back to draft'
      using errcode = '55000';
  end if;

  if old.status <> 'submitted' and new.status in ('reviewed', 'rejected') then
    raise exception 'only a submitted report can be reviewed or sent back'
      using errcode = '55000';
  end if;

  v_content_changed :=
    (new.headcount, new.work_done, new.blockers, new.serious_blocker,
     new.safety_incident, new.next_day_plan, new.work_quantities)
    is distinct from
    (old.headcount, old.work_done, old.blockers, old.serious_blocker,
     old.safety_incident, old.next_day_plan, old.work_quantities);

  if old.status = 'draft' then
    -- A draft is the author's own working copy: no history (ADR-013 D8).
    if new.status = 'submitted' then
      new.submitted_at := now();
      new.submitted_by := coalesce(auth.uid(), old.author_id);
    else
      new.submitted_at := null;
      new.submitted_by := null;
    end if;
    new.reviewed_at := null;
    new.reviewed_by := null;
    new.review_note := null;

  elsif new.status in ('reviewed', 'rejected') then
    -- Only review_daily_report() and send_back_daily_report() get here: clients
    -- cannot set either status. A decision never changes what was reported.
    if v_content_changed then
      raise exception 'a review or a send-back cannot change the report''s content'
        using errcode = '55000';
    end if;
    new.submitted_at := old.submitted_at;
    new.submitted_by := old.submitted_by;

  else
    -- submitted -> submitted (an edit), or rejected -> submitted (D4, a resubmit).
    -- The first submit stamp stays; the review fields are cleared.
    v_resubmit := old.status = 'rejected';
    new.submitted_at := old.submitted_at;
    new.submitted_by := old.submitted_by;
    new.reviewed_at  := null;
    new.reviewed_by  := null;
    new.review_note  := null;

    -- A resubmit is always an answer, so it always needs an editor and a reason
    -- and always leaves a revision, even when nothing else changed.
    if v_content_changed or v_resubmit then
      if auth.uid() is null then
        raise exception 'an edit to a submitted report needs a signed-in editor'
          using errcode = '28000';
      end if;
      if btrim(coalesce(new.edit_reason, '')) = '' then
        raise exception 'an edit to a submitted report needs a reason'
          using errcode = '22023';
      end if;

      -- The UPDATE holds this report's row lock, so two edits of one
      -- report cannot pick the same number.
      select coalesce(max(r.revision_no), 0) + 1 into v_next_no
        from public.daily_report_revisions r
       where r.report_id = old.id;

      insert into public.daily_report_revisions
        (org_id, site_id, report_id, revision_no,
         headcount, work_done, blockers, serious_blocker, safety_incident, next_day_plan,
         reason, edited_by, sent_back_reason, sent_back_by, sent_back_at, work_quantities)
      values
        (old.org_id, old.site_id, old.id, v_next_no,
         old.headcount, old.work_done, old.blockers, old.serious_blocker,
         old.safety_incident, old.next_day_plan,
         new.edit_reason, auth.uid(),
         case when v_resubmit then old.review_note end,
         case when v_resubmit then old.reviewed_by end,
         case when v_resubmit then old.reviewed_at end,
         old.work_quantities);
    end if;
  end if;

  -- Write-only: used above, never stored.
  new.edit_reason := null;
  new.updated_at  := now();
  return new;
end;
$$;

-- --------------------------------------------------------------- progress
-- Done is the sum over submitted reports (one per site per day); drafts do not count.
-- "Behind": less done than the share of days already passed, or past the end date with work left.
create view public.site_work_progress
with (security_invoker = true) as
select w.id,
       w.org_id,
       w.site_id,
       w.name,
       w.unit,
       w.target_quantity,
       w.start_date,
       w.end_date,
       w.closed,
       d.done_quantity,
       case
         when d.done_quantity >= w.target_quantity then 0
         when t.today > w.end_date then null
         else round((w.target_quantity - d.done_quantity) / (w.end_date - greatest(t.today, w.start_date) + 1), 3)
       end as daily_quantity_needed,
       (not w.closed
        and d.done_quantity < w.target_quantity
        and (t.today > w.end_date
             or d.done_quantity < w.target_quantity * (t.today - w.start_date) / (w.end_date - w.start_date + 1))
       ) as behind
from public.site_work_items w
cross join (select (now() at time zone 'Asia/Kolkata')::date as today) t
cross join lateral (
  select coalesce(sum((r.work_quantities ->> w.id::text)::numeric), 0) as done_quantity
  from public.daily_reports r
  where r.site_id = w.site_id and r.status <> 'draft'
) d;

revoke all on public.site_work_progress from public, anon, authenticated;
grant select on public.site_work_progress to authenticated;

-- ------------------------------------------------------------------- sync
-- The replay check gains the quantities; a push without them matches whatever is stored.
drop function public.daily_report_matches(uuid, uuid, date, text, integer, text, text, boolean, boolean, text);
create function public.daily_report_matches(
  p_id              uuid,
  p_site_id         uuid,
  p_report_date     date,
  p_status          text,
  p_headcount       integer,
  p_work_done       text,
  p_blockers        text,
  p_serious_blocker boolean,
  p_safety_incident boolean,
  p_next_day_plan   text,
  p_work            jsonb default null
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.daily_reports r
    where r.id = p_id
      and r.author_id = auth.uid()
      and r.site_id = p_site_id
      and r.report_date = p_report_date
      and (r.status = p_status or (r.status = 'reviewed' and p_status = 'submitted'))
      and (r.headcount, r.work_done, r.blockers, r.serious_blocker,
           r.safety_incident, r.next_day_plan)
          is not distinct from
          (p_headcount, p_work_done, p_blockers, p_serious_blocker,
           p_safety_incident, p_next_day_plan)
      and (p_work is null or r.work_quantities @> p_work)
  );
$$;

revoke all on function public.daily_report_matches(uuid, uuid, date, text, integer, text, text, boolean, boolean, text, jsonb)
  from public, anon;
-- The handler runs as the caller, so the caller needs to execute this.
grant execute on function public.daily_report_matches(uuid, uuid, date, text, integer, text, text, boolean, boolean, text, jsonb)
  to authenticated;

-- The handler of 20261222100000, carrying work_quantities.
create or replace function public.sync_daily_reports(p_record_id uuid, p_payload jsonb)
returns public.sync_result
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_org_id          uuid;
  v_site_id         uuid;
  v_report_date     date;
  v_status          text;
  v_headcount       integer;
  v_work_done       text;
  v_blockers        text;
  v_serious_blocker boolean;
  v_safety_incident boolean;
  v_next_day_plan   text;
  v_edit_reason     text;
  v_work            jsonb;
  v_bad_field       text;
  v_existing        record;
  v_rows            integer;
begin
  -- 1. The payload. Each field has one JSON type, so "12" is not a headcount
  --    and "yes" is not a flag. A value that does not cast raises 22P02.
  if jsonb_typeof(p_payload) is distinct from 'object' then
    raise exception 'the payload must be an object' using errcode = '22023';
  end if;

  select f.key into v_bad_field
    from (values ('org_id',          array['string']),
                 ('site_id',         array['string']),
                 ('report_date',     array['string']),
                 ('status',          array['string']),
                 ('headcount',       array['number', 'null']),
                 ('work_done',       array['string', 'null']),
                 ('blockers',        array['string', 'null']),
                 ('serious_blocker', array['boolean', 'null']),
                 ('safety_incident', array['boolean', 'null']),
                 ('next_day_plan',   array['string', 'null']),
                 ('edit_reason',     array['string', 'null']),
                 ('work_quantities', array['object', 'null'])) as f (key, types)
   where coalesce(jsonb_typeof(p_payload -> f.key), 'null') <> all (f.types)
   limit 1;
  if v_bad_field is not null then
    raise exception 'payload field % is missing or has the wrong type', v_bad_field
      using errcode = '22023';
  end if;

  -- The date is YYYY-MM-DD and nothing else: the cast alone would take 'yesterday',
  -- 'today' or 'epoch' and read them on the server's clock, not the phone's.
  if (p_payload ->> 'report_date') !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'report_date must be YYYY-MM-DD' using errcode = '22P02';
  end if;

  v_org_id          := (p_payload ->> 'org_id')::uuid;
  v_site_id         := (p_payload ->> 'site_id')::uuid;
  v_report_date     := (p_payload ->> 'report_date')::date;
  v_status          := p_payload ->> 'status';
  v_headcount       := (p_payload ->> 'headcount')::integer;
  v_work_done       := p_payload ->> 'work_done';
  v_blockers        := p_payload ->> 'blockers';
  v_serious_blocker := coalesce((p_payload ->> 'serious_blocker')::boolean, false);
  v_safety_incident := coalesce((p_payload ->> 'safety_incident')::boolean, false);
  v_next_day_plan   := p_payload ->> 'next_day_plan';
  v_edit_reason     := p_payload ->> 'edit_reason';
  -- No key (an older app) means no change; a key adds or replaces those items only.
  v_work            := nullif(p_payload -> 'work_quantities', 'null'::jsonb);

  -- A phone files and submits; only review_daily_report() reviews.
  if v_status not in ('draft', 'submitted') then
    raise exception 'status must be draft or submitted' using errcode = '22023';
  end if;

  -- 2. A replay of the caller's own report, answered before any permission check.
  if public.daily_report_matches(p_record_id, v_site_id, v_report_date, v_status,
                                 v_headcount, v_work_done, v_blockers,
                                 v_serious_blocker, v_safety_incident, v_next_day_plan, v_work) then
    return ('accepted', null)::public.sync_result;
  end if;

  -- 3. Insert or update, under the caller's RLS.
  select r.site_id, r.report_date, r.status
    into v_existing
    from public.daily_reports r
   where r.id = p_record_id;

  if not found then
    begin
      insert into public.daily_reports
        (id, org_id, site_id, report_date, status, headcount, work_done,
         blockers, serious_blocker, safety_incident, next_day_plan, work_quantities)
      values
        (p_record_id, v_org_id, v_site_id, v_report_date, v_status, v_headcount, v_work_done,
         v_blockers, v_serious_blocker, v_safety_incident, v_next_day_plan, coalesce(v_work, '{}'))
      on conflict (id) do nothing;
      get diagnostics v_rows = row_count;
    exception when foreign_key_violation then
      -- Sites never sync from a phone, so this is not a parent still on its
      -- way: the site is not in that organisation. Retrying cannot help.
      raise exception 'site % is not in organisation %', v_site_id, v_org_id
        using errcode = '22023';
    end;

    if v_rows = 1 then
      return ('accepted', null)::public.sync_result;
    end if;
    -- The id is taken by a report the caller cannot see, or by a push that
    -- won a race with different content.
    raise exception 'report % already exists', p_record_id using errcode = '23505';
  end if;

  if v_existing.site_id <> v_site_id or v_existing.report_date <> v_report_date then
    return ('conflict', 'different_report')::public.sync_result;
  end if;

  if v_existing.status = 'reviewed' then
    return ('conflict', 'reviewed')::public.sync_result;
  end if;

  -- ADR-042 D6: only an answer with a reason resubmits a sent-back report.
  if v_existing.status = 'rejected' and btrim(coalesce(v_edit_reason, '')) = '' then
    return ('conflict', 'sent_back')::public.sync_result;
  end if;

  update public.daily_reports
     set status          = v_status,
         headcount       = v_headcount,
         work_done       = v_work_done,
         blockers        = v_blockers,
         serious_blocker = v_serious_blocker,
         safety_incident = v_safety_incident,
         next_day_plan   = v_next_day_plan,
         work_quantities = work_quantities || coalesce(v_work, '{}'),
         edit_reason     = v_edit_reason
   where id = p_record_id;
  get diagnostics v_rows = row_count;

  if v_rows = 1 then
    return ('accepted', null)::public.sync_result;
  end if;

  -- 0 rows is never "accepted" (Nikhil's review of #35). RLS hid the row: it
  -- was reviewed after we read it, or the caller is not its author or can no
  -- longer record on its site.
  if exists (select 1 from public.daily_reports r
              where r.id = p_record_id and r.status = 'reviewed') then
    return ('conflict', 'reviewed')::public.sync_result;
  end if;
  raise exception 'not permitted to change report %', p_record_id using errcode = '42501';
end;
$$;

-- The published report view gains the quantities, last (ADR-057 C1).
create or replace view public.daily_report_status
with (security_invoker = true) as
select r.id,
       r.org_id,
       r.site_id,
       r.report_date,
       r.author_id,
       r.status,
       r.headcount,
       r.serious_blocker,
       r.safety_incident,
       (r.serious_blocker or r.safety_incident) as flagged,
       r.blockers,
       r.submitted_at,
       r.reviewed_at,
       r.reviewed_by,
       r.review_note,
       (select count(*) from public.report_photos p where p.report_id = r.id) as photo_count,
       r.work_done,
       r.next_day_plan,
       r.work_quantities
from public.daily_reports r
where r.status in ('submitted', 'reviewed', 'rejected');
