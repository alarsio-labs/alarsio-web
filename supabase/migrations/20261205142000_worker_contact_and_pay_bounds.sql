-- Workforce and Wages (TASK 03). Match the existing roster and form limits.
create or replace function public.has_worker_access(p_worker_id uuid)
returns boolean language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.workers w
     where w.id = p_worker_id
       and (
         public.can_manage_sites(w.org_id) or public.can_view_wages(w.org_id)
         or exists (
           select 1 from public.worker_site_assignments a
            where a.worker_id = w.id and a.org_id = w.org_id
              and public.has_site_access(a.site_id)
              and (a.unassigned_at is null or a.unassigned_at >=
                ((now() at time zone 'Asia/Kolkata')::date - 7)::timestamp at time zone 'Asia/Kolkata')
         )
       )
  )
$$;

-- Workforce publishes an assignment check that does not read contact data.
-- The original attendance date window and the caller's assignment RLS apply.
create function public.worker_was_rostered(p_org uuid, p_site uuid, p_worker uuid, p_day date)
returns boolean language sql stable security invoker
set search_path = public
as $$
  select exists (
    select 1 from public.worker_site_assignments a
     where a.org_id = p_org and a.site_id = p_site and a.worker_id = p_worker
       and (a.assigned_at at time zone 'Asia/Kolkata')::date <= p_day
       and (a.unassigned_at is null or (a.unassigned_at at time zone 'Asia/Kolkata')::date >= p_day)
  )
$$;

revoke all on function public.worker_was_rostered(uuid, uuid, uuid, date) from public, anon;
grant execute on function public.worker_was_rostered(uuid, uuid, uuid, date) to authenticated;

create or replace function public.attendance_entries_check_roster()
returns trigger language plpgsql security invoker
set search_path = public
as $$
begin
  if not public.worker_was_rostered(new.org_id, new.site_id, new.worker_id, new.attendance_date) then
    raise exception 'worker % was not rostered at site % on %',
      new.worker_id, new.site_id, new.attendance_date
      using errcode = '23514';
  end if;
  return null;
end;
$$;

-- Mark-all still skips inactive workers. This Workforce read exposes IDs
-- already on an authorized site's roster, with no worker contact columns.
create function public.active_worker_ids_for_capture(p_site uuid, p_day date)
returns setof uuid language sql stable security definer
set search_path = public
as $$
  select distinct a.worker_id
    from public.worker_site_assignments a
    join public.workers w on w.id = a.worker_id and w.org_id = a.org_id
   where a.site_id = p_site and public.can_record_on_site(p_site)
     and w.status = 'active'
     and (a.assigned_at at time zone 'Asia/Kolkata')::date <= p_day
     and (a.unassigned_at is null or (a.unassigned_at at time zone 'Asia/Kolkata')::date >= p_day)
$$;

revoke all on function public.active_worker_ids_for_capture(uuid, date) from public, anon;
grant execute on function public.active_worker_ids_for_capture(uuid, date) to authenticated;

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

-- These constraints immediately protect new writes. Existing append-only
-- entries must be assessed privately before the constraints are validated.
alter table public.worker_wage_rates
  add constraint worker_wage_rates_dashboard_range check (rate > 0 and rate <= 100000) not valid;
