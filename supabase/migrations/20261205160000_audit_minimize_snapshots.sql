-- Audit, Retention & Guards. ADR-071. Preserve the event envelope and allow only typed facts.
begin;

create function public.minimize_audit_snapshot(p_row jsonb)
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
      'old_overtime_hours', 'snapshot_overtime_hours', 'size_bytes', 'revision_no', 'low_stock_threshold',
      'geofence_radius_m', 'latitude', 'longitude', 'check_in_lat', 'check_in_lng', 'check_out_lat', 'check_out_lng'
    )
    when 'boolean' then key in (
      'check_in_outside_geofence', 'check_out_outside_geofence', 'safety_incident', 'serious_blocker'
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
    else false
  end
$$;

revoke all on function public.minimize_audit_snapshot(jsonb) from public, anon, authenticated;

create or replace function public.write_audit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row jsonb;
  v_org uuid;
begin
  if tg_level <> 'ROW' or tg_when <> 'AFTER' or tg_table_schema <> 'public' then
    raise exception 'write_audit requires an AFTER ROW trigger on a public table' using errcode = '39P01';
  end if;
  v_row := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  if not (v_row ? 'id') then
    raise exception 'write_audit requires an id column' using errcode = '39P01';
  end if;
  v_org := case when tg_table_name = 'organizations' then (v_row ->> 'id')::uuid else (v_row ->> 'org_id')::uuid end;
  insert into public.audit_log (table_name, row_id, operation, actor_id, org_id, old_data, new_data)
  values (tg_table_name, (v_row ->> 'id')::uuid, tg_op, auth.uid(), v_org,
    case when tg_op <> 'INSERT' then public.minimize_audit_snapshot(to_jsonb(old)) end,
    case when tg_op <> 'DELETE' then public.minimize_audit_snapshot(to_jsonb(new)) end);
  return null;
end
$$;

revoke all on function public.write_audit() from public, anon, authenticated;

-- Exclusive, transactional maintenance. Row keys, events, actors and times stay intact.
lock table public.audit_log in access exclusive mode;
drop trigger audit_log_block_mutation on public.audit_log;
update public.audit_log
   set old_data = public.minimize_audit_snapshot(old_data), new_data = public.minimize_audit_snapshot(new_data)
 where old_data is distinct from public.minimize_audit_snapshot(old_data)
    or new_data is distinct from public.minimize_audit_snapshot(new_data);
create trigger audit_log_block_mutation before update or delete on public.audit_log
  for each row execute function public.block_audit_log_mutation();

alter table public.audit_log add constraint audit_log_minimized_snapshots check (
  old_data is not distinct from public.minimize_audit_snapshot(old_data)
  and new_data is not distinct from public.minimize_audit_snapshot(new_data)
);

create function public.run_audit_retention()
returns bigint
language sql
set search_path = pg_catalog
as $$
  select public.purge_audit_log(now() - public.audit_retention_floor(), 'Scheduled audit retention expiry')
$$;

revoke all on function public.run_audit_retention() from public, anon, authenticated;

commit;
