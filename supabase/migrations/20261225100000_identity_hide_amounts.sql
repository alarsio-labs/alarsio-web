-- Identity: the owner can hide rates and amounts from one user. ADR-085 M5, ADR-089, issue #406.
-- Owners: Identity (the switch and the check), Workforce and Wage Summaries (their policies).
--
--   memberships.hide_amounts            off by default; no client can write it
--   set_hide_amounts(org, user, hidden) the owner only; an owner is never hidden
--   can_see_amounts(org)                false for a hidden caller
--
-- Money tables get one restrictive SELECT policy. It is ANDed with the existing policies, so it
-- can only take read access away, and the existing policies stay as they are. Writes go through
-- definer functions and are not affected: a user who may capture still records what they know.

alter table public.memberships
  add column hide_amounts boolean not null default false;

create function public.set_hide_amounts(p_org_id uuid, p_user_id uuid, p_hidden boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role public.app_role;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_org_id is null or not public.is_org_owner(p_org_id) then
    raise exception 'only the owner can hide amounts' using errcode = '42501';
  end if;
  if p_user_id is null or p_hidden is null then
    raise exception 'a member and a setting are required' using errcode = '22023';
  end if;

  select m.role into v_role
    from public.memberships m
   where m.org_id = p_org_id and m.user_id = p_user_id
     for update;
  if not found then
    raise exception 'user % is not a member', p_user_id using errcode = 'P0002';
  end if;
  if v_role = 'owner' then
    raise exception 'an owner always sees amounts' using errcode = '22023';
  end if;

  update public.memberships set hide_amounts = p_hidden
   where org_id = p_org_id and user_id = p_user_id;
end;
$$;

-- An owner sees amounts whatever the flag says, so a promotion needs no cleanup.
create function public.can_see_amounts(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not exists (
    select 1 from public.memberships m
    where m.org_id = p_org_id
      and m.user_id = auth.uid()
      and m.hide_amounts
      and m.role <> 'owner'
  );
$$;

revoke all on function public.set_hide_amounts(uuid, uuid, boolean) from public, anon;
revoke all on function public.can_see_amounts(uuid)                 from public, anon;
grant execute on function public.set_hide_amounts(uuid, uuid, boolean) to authenticated;
grant execute on function public.can_see_amounts(uuid)                 to authenticated;

-- ---------------------------------------------------- Workforce: wage rates
create policy worker_wage_rates_hide_amounts on public.worker_wage_rates
  as restrictive for select to authenticated
  using (public.can_see_amounts(org_id));

-- ---------------------------------------------------- Wage Summaries
create policy wage_lines_hide_amounts on public.wage_lines
  as restrictive for select to authenticated
  using (public.can_see_amounts(org_id));

create policy wage_line_days_hide_amounts on public.wage_line_days
  as restrictive for select to authenticated
  using (public.can_see_amounts(org_id));

create policy wage_adjustments_hide_amounts on public.wage_adjustments
  as restrictive for select to authenticated
  using (public.can_see_amounts(org_id));

-- A definer function skips RLS, so it asks itself. Body of 20261031100000, plus that check.
create or replace function public.wage_period_attendance_changes(p_period_id uuid)
returns table (
  worker_id               uuid,
  site_id                 uuid,
  work_date               date,
  change                  text,
  snapshot_status         text,
  snapshot_overtime_hours numeric,
  current_status          text,
  current_overtime_hours  numeric,
  amount_difference       numeric
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_period public.wage_periods;
begin
  select * into v_period from public.wage_periods p where p.id = p_period_id;
  if not found or not public.can_view_wages(v_period.org_id)
     or not public.can_see_amounts(v_period.org_id) then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if v_period.status <> 'locked' then
    raise exception 'wage period % is not locked', p_period_id using errcode = '55000';
  end if;

  return query
  select coalesce(s.worker_id, c.worker_id),
         coalesce(s.site_id, c.site_id),
         coalesce(s.work_date, c.work_date),
         case when s.worker_id is null then 'approved_after_lock' else 'changed' end,
         s.status, s.overtime_hours,
         c.status, c.overtime_hours,
         round((coalesce(c.day_amount, 0) + coalesce(c.overtime_amount, 0))
               - (coalesce(s.day_amount, 0) + coalesce(s.overtime_amount, 0)), 2)
    from (select d.worker_id, d.site_id, d.work_date, d.status, d.overtime_hours,
                 d.payable_days, d.payable_overtime_hours, d.rate, d.day_amount, d.overtime_amount
            from public.wage_line_days d where d.period_id = p_period_id) s
    full join public.wage_compute_days(v_period.org_id, v_period.start_date, v_period.end_date) c
      on c.worker_id = s.worker_id and c.site_id = s.site_id and c.work_date = s.work_date
   where s.worker_id is null
      or c.worker_id is null
      or (s.status, s.overtime_hours, s.payable_days, s.payable_overtime_hours, s.rate,
          coalesce(s.day_amount, 0) + coalesce(s.overtime_amount, 0))
         is distinct from
         (c.status, c.overtime_hours, c.payable_days, c.payable_overtime_hours, c.rate,
          coalesce(c.day_amount, 0) + coalesce(c.overtime_amount, 0))
   order by 3, 1, 2;
end;
$$;

-- Audit: show the old and new switch in the audit row. Body of 20261222110000, plus hide_amounts
-- in the boolean list.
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
      'hide_amounts'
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
