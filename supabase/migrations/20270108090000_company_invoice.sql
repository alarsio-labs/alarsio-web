-- Company invoice with GST (issue #482, ADR-092, ADR-094): an invoice to the client for a site, and
-- the credit note that corrects it. An add-on: every write needs module 'company_invoice' on.
--
-- A draft can change. An issued invoice never does: the number is given at issue, per organisation,
-- kind and financial year (April to March), with no gaps. Money is whole paise. Tax is kept to the
-- paisa and the total is rounded to the rupee. The owner, or the site's accountant, and only when
-- amounts are not hidden from them.
--
-- Also in this file:
--   minimize_audit_snapshot  keeps the invoices' ids, dates and numbers, never names or GSTINs
--   purge_closed_tenant      deletes them

-- ------------------------------------------------------------------- tables
create table public.client_invoices (
  id              uuid primary key,
  org_id          uuid not null references public.organizations (id) on delete restrict,
  site_id         uuid not null references public.sites (id) on delete restrict,
  kind            text not null check (kind in ('invoice', 'credit_note')),
  corrects_id     uuid references public.client_invoices (id) on delete restrict,
  status          text not null default 'draft' check (status in ('draft', 'issued')),
  fy              text,
  seq             integer check (seq > 0),
  number          text,
  invoice_date    date not null,
  -- Kept on the invoice itself, so a later change of address never rewrites an old invoice.
  seller_name     text not null check (char_length(seller_name) between 1 and 200),
  seller_address  text not null check (char_length(seller_address) between 1 and 500),
  seller_gstin    text check (seller_gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
  seller_state    text not null check (seller_state ~ '^(0[1-9]|[12][0-9]|3[0-8]|97)$'),
  client_name     text not null check (char_length(client_name) between 1 and 200),
  client_address  text not null check (char_length(client_address) between 1 and 500),
  client_gstin    text check (client_gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
  client_state    text not null check (client_state ~ '^(0[1-9]|[12][0-9]|3[0-8]|97)$'),
  -- The site's state: it decides CGST + SGST or IGST (ADR-094).
  supply_state    text not null check (supply_state ~ '^(0[1-9]|[12][0-9]|3[0-8]|97)$'),
  -- Basis points: 18% is 1800.
  gst_rate_bp     integer not null check (gst_rate_bp between 0 and 4000),
  taxable_paise   bigint not null check (taxable_paise >= 0),
  cgst_paise      bigint not null check (cgst_paise >= 0),
  sgst_paise      bigint not null check (sgst_paise >= 0),
  igst_paise      bigint not null check (igst_paise >= 0),
  round_off_paise integer not null check (round_off_paise between -50 and 50),
  total_paise     bigint not null check (total_paise >= 0),
  created_by      uuid not null,
  created_at      timestamptz not null default now(),
  issued_by       uuid,
  issued_at       timestamptz,
  check ((kind = 'credit_note') = (corrects_id is not null)),
  check ((status = 'issued') = (number is not null and fy is not null and seq is not null
                                and issued_at is not null and issued_by is not null)),
  unique (org_id, kind, fy, seq)
);
create index client_invoices_site_idx on public.client_invoices (site_id, invoice_date desc, created_at desc);
create index client_invoices_corrects_idx on public.client_invoices (corrects_id) where corrects_id is not null;

create table public.client_invoice_lines (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations (id) on delete restrict,
  invoice_id   uuid not null references public.client_invoices (id) on delete restrict,
  position     integer not null check (position between 1 and 100),
  description  text not null check (char_length(description) between 1 and 500),
  sac          text not null check (sac ~ '^[0-9]{4,8}$'),
  quantity     numeric(12, 3) not null check (quantity > 0),
  unit         text not null check (char_length(unit) between 1 and 20),
  rate_paise   bigint not null check (rate_paise between 0 and 100000000000),
  amount_paise bigint not null check (amount_paise between 0 and 1000000000000),
  unique (invoice_id, position)
);

-- ------------------------------------------------------------------- locked
-- Refused even for the table owner. Only a draft changes. Only the tenant purge deletes an invoice.
create function public.block_client_invoice_mutation()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE' and auth.uid() is null then
    if public.tenant_retention_delete_allowed(old.org_id, 'purge') then return old; end if;
  end if;
  if tg_table_name = 'client_invoices' then
    if tg_op = 'UPDATE' and to_jsonb(old) ->> 'status' = 'draft' then return new; end if;
  elsif tg_op = 'DELETE' then
    -- A draft's lines are replaced each time it is saved.
    if exists (select 1 from public.client_invoices i where i.id = old.invoice_id and i.status = 'draft') then
      return old;
    end if;
  end if;
  raise exception '% is locked: % is not allowed', tg_table_name, tg_op using errcode = '42501';
end;
$$;
revoke all on function public.block_client_invoice_mutation() from public, anon, authenticated;

create trigger client_invoices_block_mutation before update or delete on public.client_invoices
  for each row execute function public.block_client_invoice_mutation();
create trigger client_invoices_block_truncate before truncate on public.client_invoices
  for each statement execute function public.block_client_invoice_mutation();
create trigger client_invoice_lines_block_mutation before update or delete on public.client_invoice_lines
  for each row execute function public.block_client_invoice_mutation();
create trigger client_invoice_lines_block_truncate before truncate on public.client_invoice_lines
  for each statement execute function public.block_client_invoice_mutation();

-- ---------------------------------------------------------------------- RLS
-- The owner, or an accountant on the site, who may see amounts.
create function public.can_invoice_site(p_site_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.sites s
    where s.id = p_site_id
      and public.can_view_wages(s.org_id)
      and public.can_see_amounts(s.org_id)
      and public.has_site_access(s.id)
  );
$$;
revoke all on function public.can_invoice_site(uuid) from public, anon;
grant execute on function public.can_invoice_site(uuid) to authenticated;

alter table public.client_invoices enable row level security;
alter table public.client_invoice_lines enable row level security;

revoke all on public.client_invoices, public.client_invoice_lines from public, anon, authenticated;
grant select on public.client_invoices, public.client_invoice_lines to authenticated;

create policy client_invoices_select on public.client_invoices
  for select to authenticated
  using (public.can_invoice_site(site_id));
create policy client_invoice_lines_select on public.client_invoice_lines
  for select to authenticated
  using (exists (select 1 from public.client_invoices i where i.id = client_invoice_lines.invoice_id));

create trigger client_invoices_audit after insert or update or delete on public.client_invoices
  for each row execute function public.write_audit();
create trigger client_invoice_lines_audit after insert or update or delete on public.client_invoice_lines
  for each row execute function public.write_audit();

-- ------------------------------------------------------ save_client_invoice
-- Makes or changes a draft, with all its lines. The money is worked out here, never taken from the
-- client. A credit note takes its names, states and GST rate from the invoice it corrects.
create function public.save_client_invoice(p_id uuid, p_site_id uuid, p_invoice jsonb, p_lines jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid     uuid := auth.uid();
  v_old     public.client_invoices%rowtype;
  v_src     public.client_invoices%rowtype;
  v_org     uuid;
  v_status  text;
  v_date    date;
  v_corrects uuid;
  v_line    jsonb;
  v_n       integer := 0;
  v_qty     numeric;
  v_rate    numeric;
  v_amount  numeric;
  v_taxable bigint := 0;
  v_cgst    bigint := 0;
  v_sgst    bigint := 0;
  v_igst    bigint := 0;
  v_raw     bigint;
  v_total   bigint;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_id is null or p_invoice is null or jsonb_typeof(p_lines) is distinct from 'array'
     or jsonb_array_length(p_lines) not between 1 and 100 then
    raise exception 'an id, the invoice and 1 to 100 lines are required' using errcode = '22023';
  end if;
  if p_site_id is null or not public.can_invoice_site(p_site_id) then
    raise exception 'only the owner or the site''s accountant makes invoices' using errcode = '42501';
  end if;
  select s.org_id, s.status into v_org, v_status from public.site_directory s where s.id = p_site_id;
  if not public.module_enabled(v_org, 'company_invoice') then
    raise exception 'company invoice is switched off' using errcode = 'PS411';
  end if;
  if v_status = 'archived' then
    raise exception 'site % is archived', p_site_id using errcode = '55000';
  end if;

  select * into v_old from public.client_invoices where id = p_id for update;
  if found and (v_old.site_id <> p_site_id or v_old.status <> 'draft') then
    raise exception 'an issued invoice cannot be changed' using errcode = '55000';
  end if;

  v_date := (p_invoice ->> 'invoice_date')::date;
  v_corrects := case when v_old.id is not null then v_old.corrects_id
                     else (p_invoice ->> 'corrects_id')::uuid end;
  if v_date is null then
    raise exception 'a date is required' using errcode = '22023';
  end if;

  if v_corrects is not null then
    select * into v_src from public.client_invoices
     where id = v_corrects and site_id = p_site_id and kind = 'invoice' and status = 'issued';
    if not found then
      raise exception 'a credit note corrects an issued invoice of this site' using errcode = '22023';
    end if;
    if v_date < v_src.invoice_date then
      raise exception 'a credit note is not dated before its invoice' using errcode = '22023';
    end if;
  else
    v_src.seller_name    := btrim(p_invoice ->> 'seller_name');
    v_src.seller_address := btrim(p_invoice ->> 'seller_address');
    v_src.seller_gstin   := nullif(upper(btrim(p_invoice ->> 'seller_gstin')), '');
    v_src.seller_state   := p_invoice ->> 'seller_state';
    v_src.client_name    := btrim(p_invoice ->> 'client_name');
    v_src.client_address := btrim(p_invoice ->> 'client_address');
    v_src.client_gstin   := nullif(upper(btrim(p_invoice ->> 'client_gstin')), '');
    v_src.client_state   := p_invoice ->> 'client_state';
    v_src.supply_state   := p_invoice ->> 'supply_state';
    v_src.gst_rate_bp    := (p_invoice ->> 'gst_rate_bp')::integer;
    -- A GSTIN starts with its own state's code.
    if left(v_src.seller_gstin, 2) <> v_src.seller_state or left(v_src.client_gstin, 2) <> v_src.client_state then
      raise exception 'a GSTIN does not match its state' using errcode = '22023';
    end if;
    if v_src.gst_rate_bp is null or v_src.gst_rate_bp not between 0 and 4000 then
      raise exception 'a GST rate from 0 to 40 percent is required' using errcode = '22023';
    end if;
  end if;

  -- The lines first decide the money; they are written after the invoice row exists.
  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_qty := (v_line ->> 'quantity')::numeric;
    v_rate := (v_line ->> 'rate_paise')::numeric;
    if v_qty is null or v_qty <= 0 or v_qty <> round(v_qty, 3)
       or v_rate is null or v_rate < 0 or v_rate <> trunc(v_rate)
       or round(v_qty * v_rate) > 1000000000000 then
      raise exception 'each line needs a quantity above 0 and a rate in whole paise' using errcode = '22023';
    end if;
    v_taxable := v_taxable + round(v_qty * v_rate)::bigint;
  end loop;

  if v_src.supply_state = v_src.seller_state then
    v_cgst := round(v_taxable::numeric * v_src.gst_rate_bp / 20000)::bigint;
    v_sgst := v_cgst;
  else
    v_igst := round(v_taxable::numeric * v_src.gst_rate_bp / 10000)::bigint;
  end if;
  v_raw := v_taxable + v_cgst + v_sgst + v_igst;
  v_total := (round(v_raw::numeric / 100) * 100)::bigint;

  insert into public.client_invoices as i (
    id, org_id, site_id, kind, corrects_id, invoice_date,
    seller_name, seller_address, seller_gstin, seller_state,
    client_name, client_address, client_gstin, client_state, supply_state, gst_rate_bp,
    taxable_paise, cgst_paise, sgst_paise, igst_paise, round_off_paise, total_paise, created_by
  ) values (
    p_id, v_org, p_site_id, case when v_corrects is null then 'invoice' else 'credit_note' end, v_corrects, v_date,
    v_src.seller_name, v_src.seller_address, v_src.seller_gstin, v_src.seller_state,
    v_src.client_name, v_src.client_address, v_src.client_gstin, v_src.client_state, v_src.supply_state, v_src.gst_rate_bp,
    v_taxable, v_cgst, v_sgst, v_igst, (v_total - v_raw)::integer, v_total, v_uid
  )
  on conflict (id) do update set
    invoice_date = excluded.invoice_date,
    seller_name = excluded.seller_name, seller_address = excluded.seller_address,
    seller_gstin = excluded.seller_gstin, seller_state = excluded.seller_state,
    client_name = excluded.client_name, client_address = excluded.client_address,
    client_gstin = excluded.client_gstin, client_state = excluded.client_state,
    supply_state = excluded.supply_state, gst_rate_bp = excluded.gst_rate_bp,
    taxable_paise = excluded.taxable_paise, cgst_paise = excluded.cgst_paise, sgst_paise = excluded.sgst_paise,
    igst_paise = excluded.igst_paise, round_off_paise = excluded.round_off_paise, total_paise = excluded.total_paise;

  delete from public.client_invoice_lines where invoice_id = p_id;
  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_n := v_n + 1;
    v_qty := (v_line ->> 'quantity')::numeric;
    v_rate := (v_line ->> 'rate_paise')::numeric;
    v_amount := round(v_qty * v_rate);
    insert into public.client_invoice_lines
      (org_id, invoice_id, position, description, sac, quantity, unit, rate_paise, amount_paise)
    values
      (v_org, p_id, v_n, btrim(v_line ->> 'description'),
       coalesce(nullif(btrim(v_line ->> 'sac'), ''), '9954'), v_qty, btrim(v_line ->> 'unit'),
       v_rate::bigint, v_amount::bigint);
  end loop;
end;
$$;
revoke all on function public.save_client_invoice(uuid, uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_client_invoice(uuid, uuid, jsonb, jsonb) to authenticated;

-- ----------------------------------------------------- issue_client_invoice
-- Locks the draft and gives it the next number. Returns the number.
create function public.issue_client_invoice(p_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid     uuid := auth.uid();
  v_inv     public.client_invoices%rowtype;
  v_source  public.client_invoices%rowtype;
  v_year    integer;
  v_fy      text;
  v_seq     integer;
  v_number  text;
  v_credited bigint;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  select * into v_inv from public.client_invoices where id = p_id for update;
  if not found or not public.can_invoice_site(v_inv.site_id) then
    raise exception 'only the owner or the site''s accountant issues invoices' using errcode = '42501';
  end if;
  -- Issued twice is issued once.
  if v_inv.status = 'issued' then
    return v_inv.number;
  end if;
  if not public.module_enabled(v_inv.org_id, 'company_invoice') then
    raise exception 'company invoice is switched off' using errcode = 'PS411';
  end if;
  if v_inv.seller_gstin is null then
    raise exception 'your GSTIN is required to issue' using errcode = '23502';
  end if;
  if v_inv.total_paise <= 0 then
    raise exception 'an invoice for nothing cannot be issued' using errcode = '22023';
  end if;

  if v_inv.kind = 'credit_note' then
    -- The lock on the invoice makes two credit notes wait for each other.
    select * into v_source from public.client_invoices where id = v_inv.corrects_id for update;
    select coalesce(sum(c.taxable_paise), 0) into v_credited
      from public.client_invoices c where c.corrects_id = v_source.id and c.status = 'issued';
    if v_credited + v_inv.taxable_paise > v_source.taxable_paise then
      raise exception 'credit notes cannot exceed the invoice' using errcode = '23514';
    end if;
  end if;

  v_year := extract(year from (v_inv.invoice_date - interval '3 months'))::integer;
  v_fy := v_year::text || '-' || lpad(((v_year + 1) % 100)::text, 2, '0');
  perform pg_advisory_xact_lock(hashtextextended(v_inv.org_id::text || v_inv.kind || v_fy, 0));
  select coalesce(max(i.seq), 0) + 1 into v_seq from public.client_invoices i
   where i.org_id = v_inv.org_id and i.kind = v_inv.kind and i.fy = v_fy;
  v_number := case when v_inv.kind = 'invoice' then 'INV/' else 'CN/' end || v_fy || '/'
    || case when v_seq < 10000 then lpad(v_seq::text, 4, '0') else v_seq::text end;

  update public.client_invoices
     set status = 'issued', fy = v_fy, seq = v_seq, number = v_number, issued_by = v_uid, issued_at = now()
   where id = p_id;
  return v_number;
end;
$$;
revoke all on function public.issue_client_invoice(uuid) from public, anon;
grant execute on function public.issue_client_invoice(uuid) to authenticated;

-- ------------------------------------------- audit fields and a closed tenant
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
      'old_overtime_hours', 'snapshot_overtime_hours', 'backdate_limit_days', 'size_bytes', 'revision_no', 'low_stock_threshold', 'min_quantity',
      'geofence_radius_m', 'rate_paise', 'taxable_paise', 'cgst_paise', 'sgst_paise', 'igst_paise', 'round_off_paise', 'total_paise', 'gst_rate_bp', 'seq', 'position', 'litres', 'meter_reading', 'latitude', 'longitude', 'check_in_lat', 'check_in_lng', 'check_out_lat', 'check_out_lng'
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
        'parent_id', 'party_id', 'to_site_id', 'to_material_id', 'out_transaction_id', 'in_transaction_id',
        'item_id', 'issue_id', 'subcontractor_id', 'work_order_id', 'entry_id', 'vehicle_id', 'task_id', 'assignee_id',
        'done_by', 'invoice_id', 'corrects_id', 'issued_by')
      and value #>> '{}' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    ) or (
      key in ('created_at', 'updated_at', 'archived_at', 'assigned_at', 'unassigned_at', 'added_at', 'edited_at',
        'reviewed_at', 'submitted_at', 'accepted_at', 'revoked_at', 'requested_at', 'locked_at', 'reopened_at',
        'anonymized_at', 'check_in_at', 'check_out_at', 'expires_at', 'occurred_at', 'calculated_at',
        'consent_recorded_at', 'attendance_date', 'report_date', 'entry_date', 'work_date', 'occurred_on',
        'paid_on', 'start_date', 'end_date', 'due_on', 'effective_from', 'week_start', 'done_at', 'invoice_date', 'issued_at')
      and value #>> '{}' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}(T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,6})?(Z|[+-][0-9]{2}:[0-9]{2})?)?$'
    ) or (
      key in ('status', 'approval_status', 'review_status', 'old_status', 'new_status', 'snapshot_status')
      and value #>> '{}' in ('draft', 'submitted', 'reviewed', 'rejected', 'pending', 'approved', 'open', 'locked',
        'planned', 'active', 'inactive', 'paused', 'completed', 'archived', 'present', 'absent', 'half_day', 'leave', 'issued')
    ) or (key = 'role' and value #>> '{}' in ('owner', 'project_manager', 'supervisor', 'accountant'))
      or (key = 'pay_type' and value #>> '{}' in ('daily', 'hourly'))
      or (key = 'kind' and value #>> '{}' in ('opening', 'receipt', 'usage', 'adjustment',
        'add', 'issue', 'return', 'adjust', 'purchase', 'invoice', 'credit_note'))
      or (key = 'ownership' and value #>> '{}' in ('own', 'rented'))
      or (key = 'rate_unit' and value #>> '{}' in ('day', 'hour'))
      or (key = 'meter' and value #>> '{}' in ('km', 'hour'))
      or (key = 'condition' and value #>> '{}' in ('good', 'damaged', 'lost'))
      or (key = 'category' and value #>> '{}' in ('received', 'wages', 'material', 'transport', 'food', 'other'))
      or (key = 'module' and value #>> '{}' in ('other_expenses', 'material_requests', 'subcontractors', 'store',
        'vehicles', 'team_tasks', 'company_invoice', 'employee_documents'))
    else false
  end
$$;

-- -------------------------------------------- a closed tenant's invoices go too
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
  if exists (select 1 from storage.objects where bucket_id in ('report-photos', 'money-photos', 'material-request-photos',
    'work-entry-photos', 'task-photos')
    and name like p_org_id::text || '/%') then return false; end if;

  perform set_config('alarsio.tenant_retention_purge', p_org_id::text, true);

  delete from public.client_invoice_lines where org_id = p_org_id;
  delete from public.client_invoices where org_id = p_org_id and corrects_id is not null;
  delete from public.client_invoices where org_id = p_org_id;
  delete from public.task_photos where org_id = p_org_id;
  delete from public.task_comments where org_id = p_org_id;
  delete from public.tasks where org_id = p_org_id;
  delete from public.attendance_corrections where org_id = p_org_id;
  delete from public.wage_adjustments where org_id = p_org_id;
  delete from public.wage_period_reopens where org_id = p_org_id;
  delete from public.wage_line_days where org_id = p_org_id;
  delete from public.wage_lines where org_id = p_org_id;
  delete from public.wage_periods where org_id = p_org_id;
  delete from public.worker_advances where org_id = p_org_id and reverses_id is not null;
  delete from public.worker_advances where org_id = p_org_id;
  delete from public.work_entry_photos where org_id = p_org_id;
  delete from public.work_entries where org_id = p_org_id and reverses_id is not null;
  delete from public.work_entries where org_id = p_org_id;
  delete from public.work_order_rates where org_id = p_org_id;
  delete from public.work_orders where org_id = p_org_id;
  delete from public.subcontractor_payments where org_id = p_org_id;
  delete from public.subcontractors where org_id = p_org_id;
  delete from public.fuel_movements where org_id = p_org_id and reverses_id is not null;
  delete from public.fuel_movements where org_id = p_org_id;
  delete from public.vehicle_days where org_id = p_org_id and reverses_id is not null;
  delete from public.vehicle_days where org_id = p_org_id;
  delete from public.vehicle_rates where org_id = p_org_id;
  delete from public.vehicles where org_id = p_org_id;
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
  delete from public.store_movements where org_id = p_org_id;
  delete from public.store_items where org_id = p_org_id;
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
