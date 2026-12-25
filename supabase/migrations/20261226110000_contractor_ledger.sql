-- Contractor ledger (#408, ADR-091). Owner: Wage Summaries.
--
--   1. contractor_payments: which cash entry paid which contractor. Append-only. The money and
--      the day stay on the cash entry (the cash book's table), so cancelling that entry also
--      takes the payment off the ledger.
--   2. record_contractor_payment(): the only writer. It records the cash entry through the cash
--      book's apply_cash_entry and links it in the same transaction.
--   3. contractor_payment_lines: each payment with its cash entry.
--   4. contractor_ledger(): working days, earned, paid and balance per contractor.
--
-- approved_attendance_days gets the entry's contractor as a last column, so wages can read it.
-- purge_closed_tenant below is 20261226100000 with the one new table.

-- ------------------------------------------------ 1. contractor_payments
create table public.contractor_payments (
  -- The cash entry's own id.
  id            uuid primary key references public.cash_entries (id) on delete restrict,
  org_id        uuid not null,
  site_id       uuid not null,
  contractor_id uuid not null,
  recorded_by   uuid not null references auth.users (id),
  created_at    timestamptz not null default now(),

  constraint contractor_payments_site_fk foreign key (site_id, org_id)
    references public.sites (id, org_id) on delete restrict,
  constraint contractor_payments_contractor_fk foreign key (contractor_id, org_id)
    references public.labour_contractors (id, org_id) on delete restrict
);

create index contractor_payments_contractor_idx on public.contractor_payments (contractor_id);
create index contractor_payments_site_idx on public.contractor_payments (site_id);

-- Refused even for the table owner. Only the tenant purge may delete, as for party_entries.
create function public.block_contractor_payment_mutation()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE' and auth.uid() is null then
    if public.tenant_retention_delete_allowed(old.org_id, 'purge') then return old; end if;
  end if;
  raise exception 'contractor_payments is append-only: % is not allowed', tg_op
    using errcode = '42501';
end;
$$;

revoke all on function public.block_contractor_payment_mutation() from public, anon, authenticated;

create trigger contractor_payments_block_mutation
  before update or delete on public.contractor_payments
  for each row execute function public.block_contractor_payment_mutation();
create trigger contractor_payments_block_truncate
  before truncate on public.contractor_payments
  for each statement execute function public.block_contractor_payment_mutation();

alter table public.contractor_payments enable row level security;

-- No insert, update or delete grant: record_contractor_payment() is the only way in.
revoke all on public.contractor_payments from public, anon, authenticated;
grant select on public.contractor_payments to authenticated;

create policy contractor_payments_select on public.contractor_payments
  for select to authenticated
  using (public.can_view_wages(org_id) and public.has_site_access(site_id));

create policy contractor_payments_hide_amounts on public.contractor_payments
  as restrictive for select to authenticated
  using (public.can_see_amounts(org_id));

create trigger contractor_payments_audit
  after insert or update or delete on public.contractor_payments
  for each row execute function public.write_audit();

-- ------------------------------------------ 2. record_contractor_payment
-- SECURITY DEFINER because no client may write the link. It checks the caller itself, and
-- apply_cash_entry checks the site, the day, the amount and the back-date limit again.
create function public.record_contractor_payment(
  p_id            uuid,
  p_site_id       uuid,
  p_contractor_id uuid,
  p_entry_date    date,
  p_amount_paise  bigint,
  p_note          text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid      uuid := auth.uid();
  v_org_id   uuid;
  v_existing public.contractor_payments%rowtype;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  select c.org_id into v_org_id from public.labour_contractors c where c.id = p_contractor_id;
  if v_org_id is null
     or not (public.can_view_wages(v_org_id)
             and public.has_site_access(p_site_id)
             and public.can_see_amounts(v_org_id)) then
    raise exception 'not permitted to pay this contractor' using errcode = '42501';
  end if;

  select * into v_existing from public.contractor_payments where id = p_id;
  if found then
    if v_existing.contractor_id <> p_contractor_id then
      raise exception 'payment % already exists with different content', p_id using errcode = '23505';
    end if;
  elsif exists (select 1 from public.cash_entries where id = p_id) then
    -- A cash entry already in the book is never claimed as a contractor's payment afterwards.
    raise exception 'cash entry % already exists', p_id using errcode = '23505';
  end if;

  -- A replay with a different site, day, amount or note is refused here.
  perform public.apply_cash_entry(p_id, p_site_id, p_entry_date, 'wages', p_amount_paise, p_note, null, 'office');

  insert into public.contractor_payments (id, org_id, site_id, contractor_id, recorded_by)
  values (p_id, v_org_id, p_site_id, p_contractor_id, v_uid)
  on conflict (id) do nothing;
end;
$$;

revoke all on function public.record_contractor_payment(uuid, uuid, uuid, date, bigint, text) from public, anon;
grant execute on function public.record_contractor_payment(uuid, uuid, uuid, date, bigint, text) to authenticated;

-- ------------------------------------------- 3. contractor_payment_lines
create view public.contractor_payment_lines
with (security_invoker = true) as
select p.id,
       p.org_id,
       p.site_id,
       p.contractor_id,
       c.entry_date,
       c.amount_paise,
       c.note,
       exists (select 1 from public.cash_entries r where r.reverses_id = c.id) as cancelled
  from public.contractor_payments p
  join public.cash_entries c on c.id = p.id;

revoke all on public.contractor_payment_lines from public, anon, authenticated;
grant select on public.contractor_payment_lines to authenticated;

-- ------------------------------------------------ 4. contractor_ledger()
create or replace view public.approved_attendance_days
with (security_invoker = true) as
select e.org_id,
       e.site_id,
       e.worker_id,
       e.attendance_date as work_date,
       e.status,
       e.overtime_hours,
       d.reviewed_at     as approved_at,
       d.reviewed_by     as approved_by,
       e.id              as entry_id,
       e.contractor_id
  from public.attendance_entries e
  join public.attendance_days d
    on d.org_id = e.org_id
   and d.site_id = e.site_id
   and d.attendance_date = e.attendance_date
 where d.status = 'approved';

-- Earned is computed, never stored: approved days at the wage calculation's rate, with its
-- overtime and its caps (wage_compute_days). Paid is the contractor's payments that are not
-- cancelled, plus advances to the gang's workers. Only the sites the caller can see count.
--
-- SECURITY DEFINER skips RLS, so it asks the caller's role and hidden amounts itself: a
-- hidden user gets working days and no amounts (ADR-089).
create function public.contractor_ledger(p_org_id uuid)
returns table (
  contractor_id  uuid,
  name           text,
  working_days   numeric,
  earned_paise   bigint,
  paid_paise     bigint,
  balance_paise  bigint,
  no_rate_days   bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_see   boolean;
  v_start date;
  v_end   date;
begin
  if auth.uid() is null or not coalesce(public.can_view_wages(p_org_id), false) then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  v_see := public.can_see_amounts(p_org_id);

  select min(d.work_date), max(d.work_date) into v_start, v_end
    from public.approved_attendance_days d
   where d.org_id = p_org_id and d.contractor_id is not null;

  return query
  with work as (
    select d.contractor_id,
           sum(w.payable_days) as days,
           sum(coalesce(w.day_amount, 0) + coalesce(w.overtime_amount, 0)) as amount,
           count(*) filter (where w.rate is null
                              and (w.payable_days > 0 or w.payable_overtime_hours > 0)) as no_rate
      -- The whole organisation first, so the one-day cap across sites holds; then the caller's sites.
      from public.wage_compute_days(p_org_id, v_start, v_end) w
      join public.approved_attendance_days d
        on d.org_id = p_org_id and d.site_id = w.site_id
       and d.worker_id = w.worker_id and d.work_date = w.work_date
     where d.contractor_id is not null
       and public.has_site_access(w.site_id)
     group by d.contractor_id
  ),
  money as (
    select m.contractor_id, sum(m.paise) as paise
      from (
        select l.contractor_id, l.amount_paise as paise
          from public.contractor_payments p
          join public.contractor_payment_lines l on l.id = p.id
         where p.org_id = p_org_id and not l.cancelled and public.has_site_access(p.site_id)
        union all
        select a.contractor_id, case when a.reverses_id is null then a.amount_paise else -a.amount_paise end
          from public.worker_advances a
         where a.org_id = p_org_id and a.contractor_id is not null and public.has_site_access(a.site_id)
      ) m
     group by m.contractor_id
  )
  select c.id,
         c.name,
         coalesce(work.days, 0),
         case when v_see then round(coalesce(work.amount, 0) * 100)::bigint end,
         case when v_see then coalesce(money.paise, 0)::bigint end,
         case when v_see then (round(coalesce(work.amount, 0) * 100) - coalesce(money.paise, 0))::bigint end,
         coalesce(work.no_rate, 0)
    from public.labour_contractors c
    left join work on work.contractor_id = c.id
    left join money on money.contractor_id = c.id
   where c.org_id = p_org_id
   order by lower(c.name);
end;
$$;

revoke all on function public.contractor_ledger(uuid) from public, anon;
grant execute on function public.contractor_ledger(uuid) to authenticated;

-- ------------------------------------------------- tenant purge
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
  delete from public.organizations where id = p_org_id;

  update public.tenant_closures set purged_at = now() where org_id = p_org_id;
  perform set_config('alarsio.tenant_retention_purge', '', true);
  return true;
end
$$;
