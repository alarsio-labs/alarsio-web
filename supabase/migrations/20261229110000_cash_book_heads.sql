-- All-time cash per site and head, for the company dashboard (issue #469). Owner: Site cash book
-- (Nikhil). A published read over cash_entries and worker_advance_lines; security_invoker, so their
-- RLS and the hide-amounts rule (#406) decide what a caller sees. One row per site, source and
-- head, so a whole organisation stays far under the API's row limit.
--
-- head is the cash category, or 'advance'. A cancellation counts as minus its amount. Office-paid
-- entries are included and marked by source, as on the site cash statement (#471).

create view public.cash_book_heads
with (security_invoker = true) as
select e.org_id,
       e.site_id,
       e.source,
       e.category as head,
       sum(case when e.reverses_id is null then e.amount_paise else -e.amount_paise end)::bigint as paise
  from public.cash_entries e
 group by e.org_id, e.site_id, e.source, e.category
union all
select l.org_id,
       l.site_id,
       'site' as source,
       'advance' as head,
       sum(case when l.reverses_id is null then l.amount_paise else -l.amount_paise end)::bigint as paise
  from public.worker_advance_lines l
 group by l.org_id, l.site_id;

revoke all on public.cash_book_heads from public, anon, authenticated;
grant select on public.cash_book_heads to authenticated;
