-- Labour contractors: a gang of workers under one person (ADR-091, #408). Owner: Manish.
--
--   1. labour_contractors: a name and an optional phone. Not a worker and not a party.
--   2. workers.contractor_id: the gang a worker is in now, or none.
--   3. attendance_entries and worker_advances keep the gang the worker was in when the row
--      was saved, so moving a worker does not move past days or money.
--   4. worker_roster tells the phone which gang each worker is in.
--
-- purge_closed_tenant below is 20261224120000 with the new table added.

-- ------------------------------------------------------- 1. labour_contractors
create table public.labour_contractors (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations (id) on delete restrict,
  name       text not null check (name = btrim(name) and char_length(name) between 1 and 100),
  phone      text check (phone is null or (phone = btrim(phone) and char_length(phone) between 1 and 20)),
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),

  -- Target for the composite foreign keys that keep a gang inside its organisation.
  constraint labour_contractors_id_org_unique unique (id, org_id)
);

create unique index labour_contractors_org_name_unique on public.labour_contractors (org_id, lower(name));

alter table public.labour_contractors enable row level security;

revoke all on public.labour_contractors from public, anon, authenticated;
grant select on public.labour_contractors to authenticated;
grant insert (org_id, name, phone) on public.labour_contractors to authenticated;
grant update (name, phone) on public.labour_contractors to authenticated;

-- A supervisor picks a gang by name, so every member of the organisation reads the names.
create policy labour_contractors_select on public.labour_contractors
  for select to authenticated
  using (public.is_org_member(org_id));

-- The people who manage workers manage gangs.
create policy labour_contractors_insert on public.labour_contractors
  for insert to authenticated
  with check (public.can_manage_sites(org_id) and created_by = auth.uid());

create policy labour_contractors_update on public.labour_contractors
  for update to authenticated
  using      (public.can_manage_sites(org_id))
  with check (public.can_manage_sites(org_id));

create trigger labour_contractors_audit
  after insert or update or delete on public.labour_contractors
  for each row execute function public.write_audit();

-- ------------------------------------------------------- 2. the worker's gang
alter table public.workers
  add column contractor_id uuid;
alter table public.workers
  add constraint workers_contractor_fk foreign key (contractor_id, org_id)
    references public.labour_contractors (id, org_id) on delete restrict;
create index workers_contractor_idx on public.workers (contractor_id) where contractor_id is not null;

grant update (contractor_id) on public.workers to authenticated;

-- ------------------------------------------------- 3. the gang stays on the row
alter table public.attendance_entries
  add column contractor_id uuid;
alter table public.attendance_entries
  add constraint attendance_entries_contractor_fk foreign key (contractor_id, org_id)
    references public.labour_contractors (id, org_id) on delete restrict;
create index attendance_entries_contractor_idx
  on public.attendance_entries (contractor_id) where contractor_id is not null;

alter table public.worker_advances
  add column contractor_id uuid;
alter table public.worker_advances
  add constraint worker_advances_contractor_fk foreign key (contractor_id, org_id)
    references public.labour_contractors (id, org_id) on delete restrict;
create index worker_advances_contractor_idx
  on public.worker_advances (contractor_id) where contractor_id is not null;

-- The database sets the column; what a client sends is ignored.
-- SECURITY DEFINER so the gang is read whatever the writer can see of the worker.
create function public.stamp_attendance_contractor()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' or new.worker_id is distinct from old.worker_id then
    new.contractor_id := (select w.contractor_id from public.workers w
                           where w.id = new.worker_id and w.org_id = new.org_id);
  else
    new.contractor_id := old.contractor_id;
  end if;
  return new;
end;
$$;

revoke all on function public.stamp_attendance_contractor() from public, anon, authenticated;

create trigger attendance_entries_stamp_contractor
  before insert or update on public.attendance_entries
  for each row execute function public.stamp_attendance_contractor();

-- A reversal takes the gang of the advance it cancels, so the two always net to zero.
create function public.stamp_advance_contractor()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.reverses_id is null then
    new.contractor_id := (select w.contractor_id from public.workers w
                           where w.id = new.worker_id and w.org_id = new.org_id);
  else
    new.contractor_id := (select a.contractor_id from public.worker_advances a
                           where a.id = new.reverses_id);
  end if;
  return new;
end;
$$;

revoke all on function public.stamp_advance_contractor() from public, anon, authenticated;

create trigger worker_advances_stamp_contractor
  before insert on public.worker_advances
  for each row execute function public.stamp_advance_contractor();

-- ------------------------------------------------------------ 4. worker_roster
-- 20261017110000 with the gang added last, so existing columns keep their places.
create or replace view public.worker_roster
with (security_invoker = true) as
select a.id          as assignment_id,
       a.org_id,
       a.site_id,
       a.worker_id,
       w.code        as worker_code,
       w.full_name   as name,
       w.trade,
       w.status,
       a.assigned_at,
       a.unassigned_at,
       w.contractor_id,
       c.name        as contractor_name
from public.worker_site_assignments a
join public.workers w
  on w.id = a.worker_id and w.org_id = a.org_id
left join public.labour_contractors c
  on c.id = w.contractor_id and c.org_id = w.org_id;

revoke all on public.worker_roster from public, anon, authenticated;
grant select on public.worker_roster to authenticated;

-- ----------------------------------------------------- purge_closed_tenant
-- 20261224120000 with the gangs deleted after everything that names one.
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
  delete from public.labour_contractors where org_id = p_org_id;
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
