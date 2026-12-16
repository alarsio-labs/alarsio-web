-- Site cash book: the published view cash_book_days (ADR-083 T5, audit item 7).
--
-- Why: the owner's web overview shows cash this week. cash_book_totals is per month, and a
-- week can cross two months, so a day is the smallest grain that adds up to any window.
-- Same rules as cash_book_totals (20261128150000): per site, cash in, cash out and
-- advances paid, each net of reversals. Advances are read through the view Worker
-- advances publishes (rule 4). The box balance is still in - out - advances, never stored.
--
-- security_invoker, so it reads with the caller's RLS on cash_entries (and on the
-- advance lines): the owner every site, an accountant or supervisor their assigned
-- sites, a project manager none. Not filtered by date: the caller asks for its window.

create view public.cash_book_days
with (security_invoker = true) as
with cash as (
  select e.org_id,
         e.site_id,
         e.entry_date as day,
         sum(case when e.category = 'received'
                  then (case when e.reverses_id is null then e.amount_paise else -e.amount_paise end)
                  else 0 end)::bigint as in_paise,
         sum(case when e.category <> 'received'
                  then (case when e.reverses_id is null then e.amount_paise else -e.amount_paise end)
                  else 0 end)::bigint as out_paise
    from public.cash_entries e
   group by e.org_id, e.site_id, e.entry_date
),
adv as (
  select l.org_id,
         l.site_id,
         l.paid_on as day,
         sum(case when l.reverses_id is null then l.amount_paise else -l.amount_paise end)::bigint
           as advances_paise
    from public.worker_advance_lines l
   group by l.org_id, l.site_id, l.paid_on
)
select coalesce(c.org_id, a.org_id)     as org_id,
       coalesce(c.site_id, a.site_id)   as site_id,
       coalesce(c.day, a.day)           as day,
       coalesce(c.in_paise, 0)::bigint        as in_paise,
       coalesce(c.out_paise, 0)::bigint       as out_paise,
       coalesce(a.advances_paise, 0)::bigint  as advances_paise
  from cash c
  full join adv a on a.org_id = c.org_id and a.site_id = c.site_id and a.day = c.day;

revoke all on public.cash_book_days from public, anon, authenticated;
grant select on public.cash_book_days to authenticated;
