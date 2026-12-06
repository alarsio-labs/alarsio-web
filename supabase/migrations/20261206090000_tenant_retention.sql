-- Audit, Retention & Guards. ADR-071. Database-operator workflow for a closed tenant.
begin;

create table public.tenant_closures (
  org_id uuid primary key,
  closed_at timestamptz not null default now(),
  purged_at timestamptz,
  constraint tenant_purge_after_closure check (purged_at >= closed_at + interval '89 days')
);

alter table public.tenant_closures enable row level security;
revoke all on public.tenant_closures from public, anon, authenticated;

create function public.tenant_retention_delete_allowed(p_org_id uuid, p_phase text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select session_user = current_user and auth.uid() is null
    and p_phase in ('close', 'purge')
    and current_setting('alarsio.tenant_retention_' || p_phase, true) = p_org_id::text
    and exists (
      select 1 from public.tenant_closures where org_id = p_org_id and purged_at is null
        and (p_phase = 'close' or closed_at <= now() - interval '89 days')
    )
$$;

revoke all on function public.tenant_retention_delete_allowed(uuid, text) from public, anon, authenticated;

create or replace function public.block_daily_report_revision_mutation()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE' and auth.uid() is null then
    if public.tenant_retention_delete_allowed(old.org_id, 'purge') then return old; end if;
  end if;
  raise exception 'daily_report_revisions is append-only: % is not allowed', tg_op
    using errcode = '42501';
end;
$$;

create or replace function public.block_material_transaction_mutation()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE' and auth.uid() is null then
    if public.tenant_retention_delete_allowed(old.org_id, 'purge') then return old; end if;
  end if;
  raise exception 'material_transactions is append-only: % is not allowed', tg_op
    using errcode = '42501';
end;
$$;

create or replace function public.attendance_corrections_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE' and auth.uid() is null then
    if public.tenant_retention_delete_allowed(old.org_id, 'purge') then return old; end if;
  end if;
  if tg_op = 'DELETE' then
    raise exception 'attendance corrections are never deleted' using errcode = '55000';
  end if;

  if (new.id, new.org_id, new.site_id, new.attendance_date, new.worker_id,
      new.old_status, new.old_overtime_hours, new.old_note,
      new.new_status, new.new_overtime_hours, new.new_note,
      new.reason, new.proposed_by, new.created_at)
     is distinct from
     (old.id, old.org_id, old.site_id, old.attendance_date, old.worker_id,
      old.old_status, old.old_overtime_hours, old.old_note,
      old.new_status, old.new_overtime_hours, old.new_note,
      old.reason, old.proposed_by, old.created_at) then
    raise exception 'an attendance correction cannot be changed, only reviewed' using errcode = '55000';
  end if;

  if old.review_status <> 'pending' or new.review_status not in ('approved', 'rejected') then
    raise exception 'correction % is already %', old.id, old.review_status using errcode = '55000';
  end if;

  return new;
end;
$$;

create or replace function public.wage_block_mutation()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE' and auth.uid() is null then
    if public.tenant_retention_delete_allowed(old.org_id, 'purge') then return old; end if;
  end if;
  raise exception '% is append-only: add a new row instead', tg_table_name using errcode = '55000';
end;
$$;

create or replace function public.block_worker_advance_mutation()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE' and auth.uid() is null then
    if public.tenant_retention_delete_allowed(old.org_id, 'purge') then return old; end if;
  end if;
  raise exception 'worker_advances is append-only: % is not allowed', tg_op
    using errcode = '42501';
end;
$$;

create or replace function public.block_cash_entry_mutation()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE' and auth.uid() is null then
    if public.tenant_retention_delete_allowed(old.org_id, 'purge') then return old; end if;
  end if;
  raise exception 'cash_entries is append-only: % is not allowed', tg_op
    using errcode = '42501';
end;
$$;

create or replace function public.memberships_keep_an_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' and auth.uid() is null then
    if public.tenant_retention_delete_allowed(old.org_id, 'close') then return old; end if;
  end if;
  if old.role = 'owner' and (tg_op = 'DELETE' or new.role <> 'owner') then
    perform pg_advisory_xact_lock(hashtextextended('owners/' || old.org_id::text, 0));
    if not exists (
      select 1 from public.memberships m
      where m.org_id = old.org_id and m.role = 'owner' and m.user_id <> old.user_id
    ) then
      raise exception 'an organization needs at least one owner' using errcode = 'PT422';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

-- Prevent a queued invitation or a concurrent role operation from reopening a closed tenant.
create function public.block_closed_tenant_identity_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from public.tenant_closures where org_id = new.org_id) then
    raise exception 'tenant is closed' using errcode = '55000';
  end if;
  return new;
end
$$;

revoke all on function public.block_closed_tenant_identity_write() from public, anon, authenticated;
create trigger memberships_closed_tenant before insert or update on public.memberships
  for each row execute function public.block_closed_tenant_identity_write();
create trigger invites_closed_tenant before insert or update on public.invites
  for each row execute function public.block_closed_tenant_identity_write();

create function public.record_tenant_closure(p_org_id uuid)
returns void
language plpgsql
set search_path = public
as $$
begin
  if auth.uid() is not null then
    raise exception 'database operator required' using errcode = '42501';
  end if;
  -- Serialize with the existing invite and membership writers. The locks are held
  -- only for the short closure transaction, never while removing Storage objects.
  lock table public.invites, public.memberships in share row exclusive mode;
  if exists (select 1 from public.tenant_closures where org_id = p_org_id) then return; end if;
  perform 1 from public.organizations where id = p_org_id for update;
  if not found then raise exception 'unknown tenant' using errcode = '22023'; end if;

  insert into public.tenant_closures(org_id) values (p_org_id);
  perform set_config('alarsio.tenant_retention_close', p_org_id::text, true);
  delete from public.invites where org_id = p_org_id;
  delete from public.site_assignments where org_id = p_org_id;
  delete from public.memberships where org_id = p_org_id;
  perform set_config('alarsio.tenant_retention_close', '', true);
end
$$;

revoke all on function public.record_tenant_closure(uuid) from public, anon, authenticated;

create function public.purge_closed_tenant(p_org_id uuid)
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
  -- metadata directly, and keep report metadata while the actual files remain.
  if exists (select 1 from storage.objects where bucket_id = 'report-photos'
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
  delete from public.cash_entries where org_id = p_org_id and reverses_id is not null;
  delete from public.cash_entries where org_id = p_org_id;
  delete from public.attendance_entries where org_id = p_org_id;
  delete from public.attendance_days where org_id = p_org_id;
  delete from public.site_visits where org_id = p_org_id;
  delete from public.worker_site_assignments where org_id = p_org_id;
  delete from public.worker_wage_rates where org_id = p_org_id;
  delete from public.workers where org_id = p_org_id;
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

revoke all on function public.purge_closed_tenant(uuid) from public, anon, authenticated;

create function public.run_tenant_retention()
returns integer
language plpgsql
set search_path = public
as $$
declare
  v_org_id uuid;
  v_purged integer := 0;
begin
  for v_org_id in select org_id from public.tenant_closures
    where closed_at <= now() - interval '89 days' and purged_at is null
    order by closed_at, org_id for update skip locked
  loop
    if public.purge_closed_tenant(v_org_id) then v_purged := v_purged + 1; end if;
  end loop;
  return v_purged;
end
$$;

revoke all on function public.run_tenant_retention() from public, anon, authenticated;

commit;
