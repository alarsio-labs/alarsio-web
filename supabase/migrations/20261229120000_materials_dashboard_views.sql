-- Two published reads for the site dashboard (issue #469). Owner: Materials (Nikhil). Both are
-- security_invoker, so the RLS of the tables under them decides what a caller sees.

-- What was used on a site, per material and day.
create view public.material_used_days
with (security_invoker = true) as
select t.org_id,
       t.site_id,
       t.material_id,
       m.name,
       m.unit,
       t.occurred_on as used_on,
       sum(t.quantity) as quantity
  from public.material_transactions t
  join public.materials m on m.id = t.material_id and m.site_id = t.site_id
 where t.kind = 'usage'
 group by t.org_id, t.site_id, t.material_id, m.name, m.unit, t.occurred_on;

-- How many material requests a site has in each status.
create view public.material_request_counts
with (security_invoker = true) as
select r.org_id,
       r.site_id,
       r.status,
       count(*)::bigint as requests
  from public.material_requests r
 group by r.org_id, r.site_id, r.status;

revoke all on public.material_used_days, public.material_request_counts from public, anon, authenticated;
grant select on public.material_used_days, public.material_request_counts to authenticated;
