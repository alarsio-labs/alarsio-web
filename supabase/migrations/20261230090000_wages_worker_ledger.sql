-- worker_ledger: one worker's earned, paid and balance by month, for the worker page. Issue #470.
-- Owner: Manish (Wage Summaries).
--
-- Earned is computed, never stored: approved days at the wage calculation's rate, with its
-- overtime and its caps (wage_compute_days), as in contractor_ledger. Paid is the advances
-- to the worker, less cancellations: no other wage payment is recorded. Only the sites the
-- caller can see count.
--
-- SECURITY DEFINER skips RLS, so it asks the caller's role and hidden amounts itself: a
-- hidden user gets working days and no amounts (ADR-089).

create function public.worker_ledger(p_org_id uuid, p_worker_id uuid)
returns table (
  month         date,
  working_days  numeric,
  earned_paise  bigint,
  paid_paise    bigint,
  no_rate_days  bigint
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
   where d.org_id = p_org_id and d.worker_id = p_worker_id;

  return query
  with work as (
    select date_trunc('month', w.work_date)::date as month,
           sum(w.payable_days) as days,
           sum(coalesce(w.day_amount, 0) + coalesce(w.overtime_amount, 0)) as amount,
           count(*) filter (where w.rate is null
                              and (w.payable_days > 0 or w.payable_overtime_hours > 0)) as no_rate
      -- Every site first, so the one-day cap across sites holds; then the caller's sites.
      from public.wage_compute_days(p_org_id, v_start, v_end) w
     where w.worker_id = p_worker_id and public.has_site_access(w.site_id)
     group by 1
  ),
  money as (
    select date_trunc('month', a.paid_on)::date as month,
           sum(case when a.reverses_id is null then a.amount_paise else -a.amount_paise end) as paise
      from public.worker_advances a
     where a.org_id = p_org_id and a.worker_id = p_worker_id and public.has_site_access(a.site_id)
     group by 1
  )
  select coalesce(work.month, money.month),
         coalesce(work.days, 0),
         case when v_see then round(coalesce(work.amount, 0) * 100)::bigint end,
         case when v_see then coalesce(money.paise, 0)::bigint end,
         coalesce(work.no_rate, 0)
    from work
    full join money on money.month = work.month
   order by 1;
end;
$$;

revoke all on function public.worker_ledger(uuid, uuid) from public, anon;
grant execute on function public.worker_ledger(uuid, uuid) to authenticated;
