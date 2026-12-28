-- Materials & Inventory: debit vouchers. Stock sent to another site, or returned to a party.
-- Issue #477. Owner: Nikhil.
--
--   material_vouchers        append-only, one row per voucher; a mistake is cancelled by a reversal row
--   apply_material_voucher   the writer: owner or project manager of every site involved
--   cancel_material_voucher  the reversal
--
-- Stock moves as signed adjustments in material_transactions, so balances, alerts and phones need no
-- change. The functions write those rows themselves: apply_material_transaction() is for supervisors,
-- and a voucher is an owner's or project manager's. A return records which party took the material; no money moves.
--
-- minimize_audit_snapshot is 20261228090000 and purge_closed_tenant is 20270102090000, each with only
-- the new names added.

create table public.material_vouchers (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null,
  site_id            uuid not null,
  material_id        uuid not null,
  voucher_no         integer not null,
  quantity           numeric(12,3) not null check (quantity > 0),
  -- Exactly one destination: a material on another site, or a party.
  to_site_id         uuid,
  to_material_id     uuid,
  party_id           uuid,
  note               text check (note is null or (note = btrim(note) and char_length(note) between 1 and 300)),
  occurred_on        date not null,
  reverses_id        uuid references public.material_vouchers (id),
  out_transaction_id uuid not null references public.material_transactions (id),
  in_transaction_id  uuid references public.material_transactions (id),
  recorded_by        uuid not null references auth.users (id),
  created_at         timestamptz not null default now(),

  constraint material_vouchers_material_fk foreign key (material_id, site_id, org_id)
    references public.materials (id, site_id, org_id),
  constraint material_vouchers_to_material_fk foreign key (to_material_id, to_site_id, org_id)
    references public.materials (id, site_id, org_id),
  constraint material_vouchers_party_fk foreign key (party_id, org_id)
    references public.parties (id, org_id),
  constraint material_vouchers_destination check (
    (party_id is null and to_site_id is not null and to_material_id is not null and in_transaction_id is not null
       and to_site_id <> site_id)
    or (party_id is not null and to_site_id is null and to_material_id is null and in_transaction_id is null)
  ),
  constraint material_vouchers_number unique (org_id, voucher_no),
  -- A voucher is cancelled once.
  constraint material_vouchers_reverses_once unique (reverses_id)
);

create index material_vouchers_site_idx on public.material_vouchers (site_id, occurred_on);
create index material_vouchers_to_site_idx on public.material_vouchers (to_site_id, occurred_on);

create function public.block_material_voucher_mutation()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE' and auth.uid() is null then
    if public.tenant_retention_delete_allowed(old.org_id, 'purge') then return old; end if;
  end if;
  raise exception 'material_vouchers is append-only: % is not allowed', tg_op using errcode = '42501';
end;
$$;

revoke all on function public.block_material_voucher_mutation() from public, anon, authenticated;

create trigger material_vouchers_block_mutation
  before update or delete on public.material_vouchers
  for each row execute function public.block_material_voucher_mutation();
create trigger material_vouchers_block_truncate
  before truncate on public.material_vouchers
  for each statement execute function public.block_material_voucher_mutation();

alter table public.material_vouchers enable row level security;
revoke all on public.material_vouchers from public, anon, authenticated;
grant select on public.material_vouchers to authenticated;

-- Readable from either end.
create policy material_vouchers_select on public.material_vouchers
  for select to authenticated
  using (public.has_site_access(site_id) or public.has_site_access(to_site_id));

create trigger material_vouchers_audit
  after insert or update or delete on public.material_vouchers
  for each row execute function public.write_audit();

-- --------------------------------------------------- apply_material_voucher
create function public.apply_material_voucher(
  p_id             uuid,
  p_material_id    uuid,
  p_quantity       numeric,
  p_occurred_on    date,
  p_to_material_id uuid default null,
  p_party_id       uuid default null,
  p_note           text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid      uuid := auth.uid();
  v_quantity numeric(12,3) := p_quantity;
  v_note     text := nullif(btrim(p_note), '');
  v_from     public.materials%rowtype;
  v_to       public.materials%rowtype;
  v_existing public.material_vouchers%rowtype;
  v_dest     text;
  v_no       integer;
  v_out      uuid := gen_random_uuid();
  v_in       uuid;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_id is null or v_quantity is null or v_quantity <= 0
     or (p_to_material_id is null) = (p_party_id is null) then
    raise exception 'a quantity and one destination are required' using errcode = '22023';
  end if;

  select * into v_from from public.materials where id = p_material_id;
  if not found or not public.can_review_site(v_from.site_id) then
    raise exception 'not permitted to send this material' using errcode = '42501';
  end if;

  select * into v_existing from public.material_vouchers where id = p_id;
  if found then
    if v_existing.recorded_by = v_uid and v_existing.material_id = p_material_id
       and v_existing.quantity = v_quantity and v_existing.occurred_on = p_occurred_on
       and v_existing.to_material_id is not distinct from p_to_material_id
       and v_existing.party_id is not distinct from p_party_id
       and v_existing.note is not distinct from v_note then
      return;
    end if;
    raise exception 'voucher % already exists with different content', p_id using errcode = '23505';
  end if;

  if p_to_material_id is not null then
    select * into v_to from public.materials where id = p_to_material_id;
    if not found or v_to.org_id <> v_from.org_id or not public.can_review_site(v_to.site_id) then
      raise exception 'not permitted to receive on that material' using errcode = '42501';
    end if;
    if v_to.site_id = v_from.site_id or v_to.unit <> v_from.unit then
      raise exception 'choose a material on another site with the same unit' using errcode = '22023';
    end if;
    select name into v_dest from public.sites where id = v_to.site_id;
    v_in := gen_random_uuid();
  else
    select name into v_dest from public.parties where id = p_party_id and org_id = v_from.org_id;
    if not found then
      raise exception 'not permitted to return to that party' using errcode = '42501';
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('material_vouchers:' || v_from.org_id::text, 0));
  select coalesce(max(voucher_no), 0) + 1 into v_no from public.material_vouchers where org_id = v_from.org_id;

  if p_occurred_on is null or p_occurred_on > (now() at time zone 'utc')::date + 1
     or p_occurred_on < (now() at time zone 'utc')::date - 365 then
    raise exception 'occurred_on is missing, in the future or over 365 days ago' using errcode = '22023';
  end if;
  perform public.check_backdate_limit(v_from.site_id, p_occurred_on);

  insert into public.material_transactions
    (id, org_id, site_id, material_id, kind, quantity, reason, occurred_on, recorded_by)
  values
    (v_out, v_from.org_id, v_from.site_id, v_from.id, 'adjustment', -v_quantity,
     left(format('Voucher %s: %s %s', v_no, case when v_in is null then 'returned to' else 'sent to' end, v_dest), 500),
     p_occurred_on, v_uid);
  if v_in is not null then
    perform public.check_backdate_limit(v_to.site_id, p_occurred_on);
    insert into public.material_transactions
      (id, org_id, site_id, material_id, kind, quantity, reason, occurred_on, recorded_by)
    values
      (v_in, v_to.org_id, v_to.site_id, v_to.id, 'adjustment', v_quantity,
       left(format('Voucher %s: received from %s', v_no, (select name from public.sites where id = v_from.site_id)), 500),
       p_occurred_on, v_uid);
  end if;

  insert into public.material_vouchers
    (id, org_id, site_id, material_id, voucher_no, quantity, to_site_id, to_material_id, party_id, note,
     occurred_on, out_transaction_id, in_transaction_id, recorded_by)
  values
    (p_id, v_from.org_id, v_from.site_id, v_from.id, v_no, v_quantity, v_to.site_id, v_to.id, p_party_id, v_note,
     p_occurred_on, v_out, v_in, v_uid);
end;
$$;

-- -------------------------------------------------- cancel_material_voucher
create function public.cancel_material_voucher(p_id uuid, p_voucher_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid      uuid := auth.uid();
  -- India's day: the stock comes back today, however old the voucher is.
  v_today    date := (now() at time zone 'Asia/Kolkata')::date;
  v_row      public.material_vouchers%rowtype;
  v_existing public.material_vouchers%rowtype;
  v_no       integer;
  v_out      uuid := gen_random_uuid();
  v_in       uuid;
  v_reason   text;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_id is null then
    raise exception 'a voucher id is required' using errcode = '22023';
  end if;

  select * into v_row from public.material_vouchers where id = p_voucher_id;
  if not found or not public.can_review_site(v_row.site_id)
     or (v_row.to_site_id is not null and not public.can_review_site(v_row.to_site_id)) then
    raise exception 'not permitted to cancel this voucher' using errcode = '42501';
  end if;

  select * into v_existing from public.material_vouchers where id = p_id;
  if found then
    if v_existing.recorded_by = v_uid and v_existing.reverses_id = p_voucher_id then return; end if;
    raise exception 'voucher % already exists with different content', p_id using errcode = '23505';
  end if;

  if v_row.reverses_id is not null then
    raise exception 'a cancellation cannot be cancelled' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('material_vouchers:' || v_row.org_id::text, 0));
  if exists (select 1 from public.material_vouchers where reverses_id = p_voucher_id) then
    raise exception 'this voucher is already cancelled' using errcode = '23505';
  end if;
  select coalesce(max(voucher_no), 0) + 1 into v_no from public.material_vouchers where org_id = v_row.org_id;
  v_reason := format('Voucher %s: cancels voucher %s', v_no, v_row.voucher_no);

  insert into public.material_transactions
    (id, org_id, site_id, material_id, kind, quantity, reason, occurred_on, recorded_by)
  values
    (v_out, v_row.org_id, v_row.site_id, v_row.material_id, 'adjustment', v_row.quantity, v_reason, v_today, v_uid);
  if v_row.to_material_id is not null then
    v_in := gen_random_uuid();
    insert into public.material_transactions
      (id, org_id, site_id, material_id, kind, quantity, reason, occurred_on, recorded_by)
    values
      (v_in, v_row.org_id, v_row.to_site_id, v_row.to_material_id, 'adjustment', -v_row.quantity, v_reason, v_today, v_uid);
  end if;

  insert into public.material_vouchers
    (id, org_id, site_id, material_id, voucher_no, quantity, to_site_id, to_material_id, party_id,
     occurred_on, reverses_id, out_transaction_id, in_transaction_id, recorded_by)
  values
    (p_id, v_row.org_id, v_row.site_id, v_row.material_id, v_no, v_row.quantity, v_row.to_site_id,
     v_row.to_material_id, v_row.party_id, v_today, v_row.id, v_out, v_in, v_uid);
end;
$$;

revoke all on function public.apply_material_voucher(uuid, uuid, numeric, date, uuid, uuid, text) from public, anon;
grant execute on function public.apply_material_voucher(uuid, uuid, numeric, date, uuid, uuid, text) to authenticated;
revoke all on function public.cancel_material_voucher(uuid, uuid) from public, anon;
grant execute on function public.cancel_material_voucher(uuid, uuid) to authenticated;

-- ------------------------------------------- the audit row keeps the new ids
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
        'requested_by', 'locked_by', 'reopened_by', 'proposed_by', 'consent_recorded_by',
        'parent_id', 'party_id', 'to_site_id', 'to_material_id', 'out_transaction_id', 'in_transaction_id')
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

-- ------------------------------------------------- a closed tenant's vouchers go too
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
  if exists (select 1 from storage.objects where bucket_id in ('report-photos', 'money-photos', 'material-request-photos')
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
  delete from public.material_request_receipts where org_id = p_org_id;
  delete from public.material_request_photos where org_id = p_org_id;
  delete from public.material_requests where org_id = p_org_id;
  delete from public.material_vouchers where org_id = p_org_id;
  delete from public.material_transactions where org_id = p_org_id;
  delete from public.materials where org_id = p_org_id;
  delete from public.sites where org_id = p_org_id;
  delete from public.org_modules where org_id = p_org_id;
  delete from public.expense_heads where org_id = p_org_id;
  delete from public.organizations where id = p_org_id;

  update public.tenant_closures set purged_at = now() where org_id = p_org_id;
  perform set_config('alarsio.tenant_retention_purge', '', true);
  return true;
end
$$;
