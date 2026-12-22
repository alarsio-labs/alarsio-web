-- Sites: a back-date edit limit per user per site. ADR-085 M5, issue #407. Owner: Manish.
--
-- site_assignments gets one nullable column, backdate_limit_days. Null keeps today's access;
-- 0 means today only; N includes today and the previous N days. The owner is never limited.
--
--   set_backdate_limit(site, user, days)   owner only; Sites is the one writer of the column
--   check_backdate_limit(site, date, saved_on)
--                                          raises PS410 when a write is outside the window.
--                                          Each module that writes a dated record calls it
--                                          (wired in a later migration, one concern per PR).
--
-- A record saved offline is judged by the India date the phone saved it (saved_on), so a late
-- sync is not a refusal. A stamp later than today, or more than 7 days old, is refused. With no
-- limit set, nothing is refused. Clients get no UPDATE right on the column: the existing grant
-- is update (unassigned_at) only.
--
-- Audit: write_audit() already runs on site_assignments, but minimize_audit_snapshot (Audit,
-- Anuradha) keeps only listed numbers. backdate_limit_days is added to that list so the old
-- and new limit show in the audit row. The rest of the function is unchanged.

alter table public.site_assignments
  add column backdate_limit_days smallint,
  add constraint site_assignments_backdate_limit_days_nonneg
    check (backdate_limit_days is null or backdate_limit_days >= 0);

-- Only the owner of the site's organisation sets it, and only on an open assignment.
create function public.set_backdate_limit(p_site_id uuid, p_user_id uuid, p_days integer)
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
  if p_days is not null and (p_days < 0 or p_days > 32767) then
    raise exception 'the limit must be 0 or more days' using errcode = '22023';
  end if;

  select s.org_id into v_org_id from public.sites s where s.id = p_site_id;
  if v_org_id is null or not public.is_org_owner(v_org_id) then
    raise exception 'only the owner can set a back-date limit' using errcode = '42501';
  end if;

  update public.site_assignments
     set backdate_limit_days = p_days
   where site_id = p_site_id and user_id = p_user_id and unassigned_at is null;
  if not found then
    raise exception 'user % has no open assignment on site %', p_user_id, p_site_id
      using errcode = 'P0002';
  end if;
end;
$$;

-- Raises PS410 when the caller may not write a record dated p_record_date on this site.
-- p_saved_on is the India date the phone saved the record; null means "now" (online).
create function public.check_backdate_limit(
  p_site_id     uuid,
  p_record_date date,
  p_saved_on    date default null
)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org_id uuid;
  v_limit  smallint;
  v_today  date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if p_record_date is null then
    return;
  end if;

  select s.org_id into v_org_id from public.sites s where s.id = p_site_id;
  if v_org_id is null or public.is_org_owner(v_org_id) then
    return;
  end if;

  select a.backdate_limit_days into v_limit
    from public.site_assignments a
   where a.site_id = p_site_id and a.user_id = auth.uid() and a.unassigned_at is null;
  if v_limit is null then
    return;
  end if;

  if p_saved_on is not null and (p_saved_on > v_today or p_saved_on < v_today - 7) then
    raise exception 'outside the edit window' using errcode = 'PS410';
  end if;
  if p_record_date < coalesce(p_saved_on, v_today) - v_limit then
    raise exception 'outside the edit window' using errcode = 'PS410';
  end if;
end;
$$;

revoke all on function public.set_backdate_limit(uuid, uuid, integer)        from public, anon;
revoke all on function public.check_backdate_limit(uuid, date, date)         from public, anon;
grant execute on function public.set_backdate_limit(uuid, uuid, integer)     to authenticated;
grant execute on function public.check_backdate_limit(uuid, date, date)      to authenticated;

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
