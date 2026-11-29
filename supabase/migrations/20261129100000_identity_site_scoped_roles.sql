-- Identity & Access: a project manager and an accountant see only the sites they are
-- assigned to. ADR-061.
--
--   1. Backfill first: every project manager and accountant is assigned to every site
--      that is not archived, so nobody loses access on the day this ships.
--   2. has_site_access: only the owner reads every site. The others need an open assignment.
--   3. can_manage_site(site) is new: the owner, or a project manager assigned to the site.
--      It replaces can_manage_sites(org) wherever the row belongs to one site. can_manage_sites
--      keeps its org-level meaning (create a site, the worker roster, import, anonymize).
--   4. can_review_site: the same owner-or-assigned-project-manager rule.
--   5. A project manager who creates a site is assigned to it by a trigger.
--   6. Accountant: advances and cash follow site assignment. Wage periods, wage tables,
--      workers, rates and approved attendance for the wage run stay organisation-wide.
--      The wage functions are SECURITY DEFINER and no table forces RLS, so they still
--      read every site.
--
-- A site INSERT cannot return its own row to a project manager: the assignment is written
-- by an AFTER trigger, after the select policy has looked. The web insert asks for no row.

-- ---------------------------------------------------------------- 1. backfill
-- assigned_by is the site's creator: a migration has no signed-in user.
insert into public.site_assignments (org_id, site_id, user_id, assigned_by)
select s.org_id, s.id, m.user_id, s.created_by
  from public.sites s
  join public.memberships m on m.org_id = s.org_id
 where m.role in ('project_manager', 'accountant')
   and s.status <> 'archived'
   and not exists (
     select 1 from public.site_assignments a
      where a.site_id = s.id and a.user_id = m.user_id and a.unassigned_at is null
   );

-- ------------------------------------------------------------ 2. has_site_access
create or replace function public.has_site_access(p_site_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.sites s
    join public.memberships m
      on m.org_id = s.org_id and m.user_id = auth.uid()
    where s.id = p_site_id
      and (
        m.role = 'owner'
        or exists (
          select 1 from public.site_assignments a
          where a.site_id = s.id
            and a.user_id = m.user_id
            and a.unassigned_at is null
        )
      )
  );
$$;

-- --------------------------------------------- 3 and 4. one-site manage and review
create function public.can_manage_site(p_site_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.sites s
    join public.memberships m
      on m.org_id = s.org_id and m.user_id = auth.uid()
    where s.id = p_site_id
      and m.role in ('owner', 'project_manager')
      and public.has_site_access(s.id)
  );
$$;

revoke all on function public.can_manage_site(uuid) from public, anon;
grant execute on function public.can_manage_site(uuid) to authenticated;

create or replace function public.can_review_site(p_site_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.sites s
    join public.memberships m
      on m.org_id = s.org_id and m.user_id = auth.uid()
    where s.id = p_site_id
      and m.role in ('owner', 'project_manager')
      and public.has_site_access(s.id)
  );
$$;

-- Sites policies: edit a site, assign people to it, put workers and materials on it.
drop policy sites_update on public.sites;
create policy sites_update on public.sites
  for update to authenticated
  using      (public.can_manage_site(id) and status <> 'archived')
  with check (public.can_manage_site(id) and status <> 'archived');

drop policy site_assignments_insert on public.site_assignments;
drop policy site_assignments_update on public.site_assignments;
create policy site_assignments_insert on public.site_assignments
  for insert to authenticated
  with check (public.can_manage_site(site_id) and unassigned_at is null);
create policy site_assignments_update on public.site_assignments
  for update to authenticated
  using      (public.can_manage_site(site_id) and unassigned_at is null)
  with check (public.can_manage_site(site_id) and unassigned_at is not null);

drop policy wsa_insert on public.worker_site_assignments;
drop policy wsa_update on public.worker_site_assignments;
create policy wsa_insert on public.worker_site_assignments
  for insert to authenticated
  with check (public.can_manage_site(site_id) and unassigned_at is null);
create policy wsa_update on public.worker_site_assignments
  for update to authenticated
  using      (public.can_manage_site(site_id) and unassigned_at is null)
  with check (public.can_manage_site(site_id) and unassigned_at is not null);

drop policy materials_insert on public.materials;
drop policy materials_update on public.materials;
create policy materials_insert on public.materials
  for insert to authenticated
  with check (public.can_manage_site(site_id));
create policy materials_update on public.materials
  for update to authenticated
  using      (public.can_manage_site(site_id))
  with check (public.can_manage_site(site_id));

-- Same body as 20261009180000_archive_site.sql, with the one-site check.
create or replace function public.archive_site(p_site_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid    uuid := auth.uid();
  v_status text;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  -- Lock the row so a concurrent assignment or edit waits for us.
  select s.status
    into v_status
    from public.sites s
   where s.id = p_site_id
     for update;

  -- Same error for "no such site" and "not yours", so a caller cannot probe
  -- for site ids in other organisations.
  if not found or not public.can_manage_site(p_site_id) then
    raise exception 'not permitted to archive this site' using errcode = '42501';
  end if;

  if v_status = 'archived' then
    return;
  end if;

  update public.sites
     set status      = 'archived',
         archived_at = now(),
         archived_by = v_uid
   where id = p_site_id;

  update public.site_assignments
     set unassigned_at = now(),
         unassigned_by = v_uid
   where site_id = p_site_id
     and unassigned_at is null;
end;
$$;

-- --------------------------------------------------- 5. creator is assigned
-- Owned by Sites and writes only site_assignments. SECURITY DEFINER because the new
-- project manager cannot assign anyone to a site they are not yet on.
create function public.sites_assign_creator()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.site_assignments (org_id, site_id, user_id, assigned_by)
  select new.org_id, new.id, m.user_id, m.user_id
    from public.memberships m
   where m.org_id = new.org_id
     and m.user_id = new.created_by
     and m.role = 'project_manager';
  return null;
end;
$$;

revoke all on function public.sites_assign_creator() from public, anon, authenticated;

create trigger sites_assign_creator
  after insert on public.sites
  for each row execute function public.sites_assign_creator();

-- ---------------------------------------------------------- 6. accountant
drop policy worker_advances_select on public.worker_advances;
create policy worker_advances_select on public.worker_advances
  for select to authenticated
  using ((public.can_view_wages(org_id) and public.has_site_access(site_id))
         or public.can_record_on_site(site_id));

drop policy cash_entries_select on public.cash_entries;
create policy cash_entries_select on public.cash_entries
  for select to authenticated
  using ((public.can_view_wages(org_id) and public.has_site_access(site_id))
         or public.can_record_on_site(site_id));

-- Body of 20261128100000_advance_reversal_same_day.sql, with the accountant also needing
-- an assignment to the site.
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

-- Body of 20261128150000_cash_entries.sql, with the accountant also needing an assignment.
create or replace function public.apply_cash_entry(
  p_id           uuid,
  p_site_id      uuid,
  p_entry_date   date,
  p_category     text,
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
  v_existing public.cash_entries%rowtype;
  v_target   public.cash_entries%rowtype;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_id is null then
    raise exception 'a cash entry id is required' using errcode = '22023';
  end if;

  -- A replay of the caller's own record is answered before any permission check, so a
  -- phone that missed the answer still hears "done". Only the author's exact record
  -- matches, so it reveals nothing.
  select * into v_existing from public.cash_entries where id = p_id;
  if found and public.cash_entry_matches(v_existing, v_uid, p_site_id, p_entry_date,
                                         p_category, p_amount_paise, v_note, p_reverses_id) then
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

  if p_reverses_id is not null then
    -- A reversal cancels one entry of this site for its whole amount, on its day, in its
    -- category. It cannot itself be cancelled.
    select * into v_target from public.cash_entries where id = p_reverses_id;
    if not found
       or v_target.site_id <> p_site_id
       or v_target.reverses_id is not null
       or v_target.entry_date <> p_entry_date
       or v_target.category <> p_category
       or v_target.amount_paise <> p_amount_paise then
      raise exception 'cash entry % cannot be reversed this way', p_reverses_id
        using errcode = '23514';
    end if;
  end if;

  -- A second reversal of the same entry hits cash_entries_reverses_once (23505).
  insert into public.cash_entries
    (id, org_id, site_id, entry_date, category, amount_paise, note, reverses_id, recorded_by)
  values
    (p_id, v_org_id, p_site_id, p_entry_date, p_category, p_amount_paise, v_note, p_reverses_id, v_uid)
  on conflict (id) do nothing;

  if found then
    return;
  end if;

  -- Lost a race with the same id: a replay if it matches, a conflict if not.
  select * into v_existing from public.cash_entries where id = p_id;
  if not public.cash_entry_matches(v_existing, v_uid, p_site_id, p_entry_date,
                                   p_category, p_amount_paise, v_note, p_reverses_id) then
    raise exception 'cash entry % already exists with different content', p_id
      using errcode = '23505';
  end if;
end;
$$;
