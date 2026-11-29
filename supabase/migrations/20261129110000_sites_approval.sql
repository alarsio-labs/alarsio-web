-- Sites: the owner approves or rejects a site a project manager created. ADR-062.
--
--   1. Four columns on sites. Existing sites are backfilled to 'approved' before the
--      default becomes 'pending', so nothing turns pending on the day this ships.
--   2. A BEFORE INSERT trigger: a site a project manager creates is 'pending'; any other
--      creator (in practice the owner, who alone else may insert) gets 'approved' at once.
--      The web insert asks for no row back, so a trigger is the only place this can work.
--   3. review_site(): the only way a site is decided. Owner only.
--   4. can_record_on_site() is false until the site is approved, so a pending or rejected
--      site takes no attendance, report or material movement.
--   5. site_details carries the status, so the phone can leave a site that is not approved.
--
-- approved_by and approved_at hold the owner's decision of either kind: for a rejected site
-- they say who rejected it and when. They stay null on a pending site. A backfilled site
-- has the migration time and no approver.

-- ---------------------------------------------------------------- 1. columns
-- One column per statement: the export guard test reads the columns from these lines.
alter table public.sites
  add column approval_status text not null default 'approved'
    check (approval_status in ('pending', 'approved', 'rejected'));
alter table public.sites
  add column approved_by uuid references auth.users (id);
alter table public.sites
  add column approved_at timestamptz default now();
alter table public.sites
  add column rejection_reason text
    check (rejection_reason = btrim(rejection_reason) and char_length(rejection_reason) between 1 and 1000);

-- The defaults above stamped every existing row as approved. From here a new row is pending.
alter table public.sites
  alter column approval_status set default 'pending',
  alter column approved_at drop default;

alter table public.sites
  add constraint sites_approval_consistent check (
    (approval_status = 'pending') = (approved_at is null)
    and (approved_by is null or approved_at is not null)
    and (approval_status = 'rejected') = (rejection_reason is not null)
  );

-- ------------------------------------------------------- 2. how a site starts
-- SECURITY DEFINER so it can read memberships. It overrides whatever the insert named,
-- though no client has a column grant on these four.
create function public.sites_set_approval()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.rejection_reason := null;
  if exists (
    select 1 from public.memberships m
     where m.org_id = new.org_id
       and m.user_id = new.created_by
       and m.role = 'project_manager'
  ) then
    new.approval_status := 'pending';
    new.approved_by := null;
    new.approved_at := null;
  else
    new.approval_status := 'approved';
    new.approved_by := new.created_by;
    new.approved_at := now();
  end if;
  return new;
end;
$$;

revoke all on function public.sites_set_approval() from public, anon, authenticated;

create trigger sites_set_approval
  before insert on public.sites
  for each row execute function public.sites_set_approval();

-- ------------------------------------------------------------- 3. review_site
-- Same shape as review_daily_report(): one error for "no such site" and "not the owner",
-- the row locked while it is decided, and a repeat of the current decision does nothing.
-- sites_audit records the change. A pending site is decided once; an approved one is final;
-- a rejected one may still be approved, as a new decision by the owner (ADR-062 A4).
create function public.review_site(p_site_id uuid, p_decision text, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid         uuid := auth.uid();
  v_org_id      uuid;
  v_approval    text;
  v_site_status text;
  v_reason      text := nullif(btrim(p_reason), '');
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_decision is null or p_decision not in ('approved', 'rejected') then
    raise exception 'decision must be approved or rejected' using errcode = '22023';
  end if;

  select s.org_id, s.approval_status, s.status
    into v_org_id, v_approval, v_site_status
    from public.sites s
   where s.id = p_site_id
     for update;

  if not found or not public.is_org_owner(v_org_id) then
    raise exception 'not permitted to review this site' using errcode = '42501';
  end if;

  if v_approval = p_decision then
    return;
  end if;
  if v_site_status = 'archived' then
    raise exception 'site % is archived', p_site_id using errcode = '55000';
  end if;
  if v_approval = 'approved' then
    raise exception 'an approved site cannot be rejected' using errcode = '55000';
  end if;
  if p_decision = 'rejected' and (v_reason is null or char_length(v_reason) > 1000) then
    raise exception 'a rejection needs a reason of 1 to 1000 characters' using errcode = '22023';
  end if;

  update public.sites
     set approval_status  = p_decision,
         approved_by      = v_uid,
         approved_at      = now(),
         rejection_reason = case when p_decision = 'rejected' then v_reason end
   where id = p_site_id;
end;
$$;

revoke all on function public.review_site(uuid, text, text) from public, anon;
grant execute on function public.review_site(uuid, text, text) to authenticated;

-- --------------------------------------------------------- 4. no records yet
-- Body of 20261016100000_identity_role_predicates.sql (ADR-061 did not change it), with
-- the site also having to be approved.
create or replace function public.can_record_on_site(p_site_id uuid)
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
    join public.site_assignments a
      on a.site_id = s.id and a.user_id = m.user_id and a.unassigned_at is null
    where s.id = p_site_id
      and s.status <> 'archived'
      and s.approval_status = 'approved'
      and m.role = 'supervisor'
  );
$$;

-- --------------------------------------------------- 5. the phone's site view
-- Same columns as 20261024100000_sites_details_view.sql, with the status last.
create or replace view public.site_details
with (security_invoker = true) as
select s.id,
       s.org_id,
       s.name,
       s.address,
       s.status,
       s.latitude,
       s.longitude,
       s.geofence_radius_m,
       s.approval_status
from public.sites s;
