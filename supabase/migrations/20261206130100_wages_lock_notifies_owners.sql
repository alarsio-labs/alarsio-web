-- Wage Summaries: locking a wage period tells the organisation's other owners (ADR-075).
-- Owner: Manish. Same function as 20261031100000, plus one notify_users call at the end.
-- The text holds no name and no amount. A push that fails never stops the lock.

create or replace function public.lock_wage_period(p_period_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_period public.wage_periods;
begin
  -- Permission first, on an unlocked read, so a caller who may not lock this period never
  -- takes a row lock on it; then the row lock, and the status read again under it.
  select * into v_period from public.wage_periods where id = p_period_id;
  if not found or not public.can_view_wages(v_period.org_id) then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  select * into v_period from public.wage_periods where id = p_period_id for update;
  if v_period.status = 'locked' then
    return;
  end if;

  if v_period.end_date >= (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'wage period % has not ended yet', p_period_id using errcode = '55000';
  end if;

  perform public.wage_recalculate(p_period_id);

  if exists (select 1 from public.wage_lines l where l.period_id = p_period_id and l.no_rate_days > 0) then
    raise exception 'wage period % has payable days with no rate', p_period_id using errcode = '55000';
  end if;

  update public.wage_periods
     set status = 'locked', locked_at = now(), locked_by = auth.uid()
   where id = p_period_id;

  perform public.notify_users(
    array(select m.user_id from public.memberships m
           where m.org_id = v_period.org_id and m.role = 'owner' and m.user_id <> auth.uid()),
    'Alarsio',
    'A wage period was locked. · एक वेतन अवधि लॉक हुई।',
    'wage_locked');
end;
$$;
