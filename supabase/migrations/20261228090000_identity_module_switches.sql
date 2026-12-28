-- Identity: an owner switches each add-on module on or off. ADR-092 N4 to N6, issue #467.
-- Owner: Manish (Identity).
--
--   org_modules                              one row per organisation and add-on; no row means off
--   set_module_enabled(org, module, enabled) the owner only; the one writer
--   module_enabled(org, module)              what every add-on write path asks
--
-- Read policies do not ask the switch, so switching off hides and refuses but loses nothing. A core
-- module is not in the list below, so it has no switch. minimize_audit_snapshot is 20261225100000 and
-- purge_closed_tenant is 20261226110000, each with only the new names added.

create table public.org_modules (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id),
  module text not null check (module in (
    'other_expenses', 'material_requests', 'subcontractors', 'store', 'vehicles',
    'team_tasks', 'company_invoice', 'employee_documents'
  )),
  enabled boolean not null,
  updated_at timestamptz not null default now(),
  unique (org_id, module)
);

alter table public.org_modules enable row level security;
revoke all on public.org_modules from public, anon, authenticated;
grant select on public.org_modules to authenticated;

create policy org_modules_select on public.org_modules
  for select to authenticated
  using (public.is_org_member(org_id));

create trigger org_modules_audit
  after insert or update or delete on public.org_modules
  for each row execute function public.write_audit();

create function public.set_module_enabled(p_org_id uuid, p_module text, p_enabled boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_org_id is null or not public.is_org_owner(p_org_id) then
    raise exception 'only the owner can switch a module on or off' using errcode = '42501';
  end if;
  if p_enabled is null or p_module is null or p_module not in (
    'other_expenses', 'material_requests', 'subcontractors', 'store', 'vehicles',
    'team_tasks', 'company_invoice', 'employee_documents'
  ) then
    raise exception 'an add-on module and a setting are required' using errcode = '22023';
  end if;

  -- The same setting again changes nothing, so it writes no audit row.
  insert into public.org_modules as o (org_id, module, enabled)
  values (p_org_id, p_module, p_enabled)
  on conflict (org_id, module) do update
     set enabled = excluded.enabled, updated_at = now()
   where o.enabled <> excluded.enabled;
end;
$$;

-- False for a caller who is not a member, and while there is no row.
create function public.module_enabled(p_org_id uuid, p_module text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_org_member(p_org_id) and exists (
    select 1 from public.org_modules o
    where o.org_id = p_org_id and o.module = p_module and o.enabled
  );
$$;

revoke all on function public.set_module_enabled(uuid, text, boolean) from public, anon;
revoke all on function public.module_enabled(uuid, text)              from public, anon;
grant execute on function public.set_module_enabled(uuid, text, boolean) to authenticated;
grant execute on function public.module_enabled(uuid, text)              to authenticated;

-- ------------------------------------------------- the audit row shows the switch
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
      'old_overtime_hours', 'snapshot_overtime_hours', 'backdate_limit_days', 'size_bytes', 'revision_no', 'low_stock_threshold',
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
        'requested_by', 'locked_by', 'reopened_by', 'proposed_by', 'consent_recorded_by')
      and value #>> '{}' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    ) or (
      key in ('created_at', 'updated_at', 'archived_at', 'assigned_at', 'unassigned_at', 'added_at', 'edited_at',
        'reviewed_at', 'submitted_at', 'accepted_at', 'revoked_at', 'requested_at', 'locked_at', 'reopened_at',
        'anonymized_at', 'check_in_at', 'check_out_at', 'expires_at', 'occurred_at', 'calculated_at',
        'consent_recorded_at', 'attendance_date', 'report_date', 'entry_date', 'work_date', 'occurred_on',
        'paid_on', 'start_date', 'end_date', 'effective_from', 'week_start')
      and value #>> '{}' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}(T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,6})?(Z|[+-][0-9]{2}:[0-9]{2})?)?$'
    ) or (
      key in ('status', 'approval_status', 'review_status', 'old_status', 'new_status', 'snapshot_status')
      and value #>> '{}' in ('draft', 'submitted', 'reviewed', 'rejected', 'pending', 'approved', 'open', 'locked',
        'planned', 'active', 'inactive', 'paused', 'completed', 'archived', 'present', 'absent', 'half_day', 'leave')
    ) or (key = 'role' and value #>> '{}' in ('owner', 'project_manager', 'supervisor', 'accountant'))
      or (key = 'pay_type' and value #>> '{}' in ('daily', 'hourly'))
      or (key = 'kind' and value #>> '{}' in ('opening', 'receipt', 'usage', 'adjustment'))
      or (key = 'category' and value #>> '{}' in ('received', 'wages', 'material', 'transport', 'food', 'other'))
      or (key = 'module' and value #>> '{}' in ('other_expenses', 'material_requests', 'subcontractors', 'store',
        'vehicles', 'team_tasks', 'company_invoice', 'employee_documents'))
    else false
  end
$$;

-- ------------------------------------------------- a closed tenant's switches go too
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
  delete from public.workers where org_id = p_org_id;
  delete from public.labour_contractors where org_id = p_org_id;
  delete from public.daily_report_revisions where org_id = p_org_id;
  delete from public.report_photos where org_id = p_org_id;
  delete from public.daily_reports where org_id = p_org_id;
  delete from public.material_requests where org_id = p_org_id;
  delete from public.material_transactions where org_id = p_org_id;
  delete from public.materials where org_id = p_org_id;
  delete from public.sites where org_id = p_org_id;
  delete from public.org_modules where org_id = p_org_id;
  delete from public.organizations where id = p_org_id;

  update public.tenant_closures set purged_at = now() where org_id = p_org_id;
  perform set_config('alarsio.tenant_retention_purge', '', true);
  return true;
end
$$;
