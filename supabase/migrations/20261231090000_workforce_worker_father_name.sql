-- Workforce: a worker's father's name, so two workers with one name can be told
-- apart when attendance is marked. Owner: Manish. Issue #473.
-- Personal data: optional, never required, and removed by anonymize_worker().

alter table public.workers
  add column father_name text
  constraint workers_father_name_trimmed
  check (father_name is null
         or (father_name = btrim(father_name) and char_length(father_name) between 1 and 120));

grant insert (father_name), update (father_name) on public.workers to authenticated;

-- 20261226100000 with father_name added last, so existing columns keep their places.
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
       c.name        as contractor_name,
       w.father_name
from public.worker_site_assignments a
join public.workers w
  on w.id = a.worker_id and w.org_id = a.org_id
left join public.labour_contractors c
  on c.id = w.contractor_id and c.org_id = w.org_id;

revoke all on public.worker_roster from public, anon, authenticated;
grant select on public.worker_roster to authenticated;

-- 20261016130000 with father_name cleared too. create or replace keeps the grants.
create or replace function public.anonymize_worker(p_worker_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  select w.org_id into v_org_id
    from public.workers w
   where w.id = p_worker_id
     for update;

  -- Same error for "no such worker" and "not yours", so a caller cannot probe
  -- for worker ids in other organisations.
  if not found or not public.can_manage_sites(v_org_id) then
    raise exception 'not permitted to anonymize this worker' using errcode = '42501';
  end if;

  update public.workers
     set full_name     = 'Anonymized worker',
         father_name   = null,
         phone         = null,
         status        = 'inactive',
         anonymized_at = coalesce(anonymized_at, now())
   where id = p_worker_id;

  -- A retired worker holds no open site assignment.
  update public.worker_site_assignments
     set unassigned_at = now(),
         unassigned_by = auth.uid()
   where worker_id = p_worker_id
     and unassigned_at is null;
end;
$$;

-- 20261205170000 with father_name needing consent too. create or replace keeps the revoke.
create or replace function public.workers_record_consent()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  v_uid uuid := auth.uid();
  v_requires_consent boolean;
begin
  if tg_op = 'INSERT' then
    v_requires_consent := true;
  else
    v_requires_consent := new.phone is distinct from old.phone or new.full_name is distinct from old.full_name
      or new.father_name is distinct from old.father_name;
    -- Withdrawal removes the live contact data through anonymize_worker().
    if new.anonymized_at is not null and old.anonymized_at is null then
      new.consent_recorded_at := null;
      new.consent_recorded_by := null;
      return new;
    end if;
  end if;

  if v_uid is not null and v_requires_consent and new.consent_attested is not true then
    raise exception 'worker consent attestation required' using errcode = 'PT428';
  end if;
  if new.consent_attested and v_uid is not null then
    new.consent_recorded_at := now();
    new.consent_recorded_by := v_uid;
  end if;
  new.consent_attested := false;
  return new;
end
$$;
