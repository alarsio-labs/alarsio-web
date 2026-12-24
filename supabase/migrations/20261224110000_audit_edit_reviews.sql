-- Audit, Retention & Guards: the owner's edit review queue.
-- Owner: Anuradha. Issue #438, ADR-085 M6, ADR-087.
--
-- Both views are security_invoker, so audit_log's owner-only policy (20261016150000)
-- is what keeps every other role and organisation out.

-- Which audit events are an edit or a reversal. A first record, an approval and a review
-- are not. An event with no actor is maintenance, not an edit made on site.
create view public.edit_events
with (security_invoker = true) as
select a.id as audit_id,
       a.org_id,
       a.table_name,
       a.row_id,
       a.actor_id,
       a.occurred_at,
       (a.new_data ->> 'site_id')::uuid as site_id,
       a.old_data,
       a.new_data
from public.audit_log a
where a.actor_id is not null
  and ((a.table_name = 'attendance_entries' and a.operation = 'UPDATE')
    or (a.table_name in ('cash_entries', 'worker_advances') and a.operation = 'INSERT' and a.new_data ? 'reverses_id')
    or (a.table_name = 'material_transactions' and a.operation = 'INSERT' and a.new_data ->> 'kind' = 'adjustment')
    or (a.table_name = 'daily_report_revisions' and a.operation = 'INSERT'));

-- The same condition, so the Today count does not read the whole trail.
create index audit_log_edit_events_idx on public.audit_log (org_id, id)
where actor_id is not null
  and ((table_name = 'attendance_entries' and operation = 'UPDATE')
    or (table_name in ('cash_entries', 'worker_advances') and operation = 'INSERT' and new_data ? 'reverses_id')
    or (table_name = 'material_transactions' and operation = 'INSERT' and new_data ->> 'kind' = 'adjustment')
    or (table_name = 'daily_report_revisions' and operation = 'INSERT'));

create table public.edit_reviews (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  -- No foreign key: it would answer a truncate of audit_log before the append-only guard does.
  audit_id    bigint not null unique,
  checked_by  uuid not null default auth.uid() references auth.users (id),
  checked_at  timestamptz not null default now()
);

create index edit_reviews_org_idx on public.edit_reviews (org_id);
create index edit_reviews_checked_by_idx on public.edit_reviews (checked_by);

alter table public.edit_reviews enable row level security;

revoke all on public.edit_reviews, public.edit_events from public, anon, authenticated;
grant select on public.edit_reviews, public.edit_events to authenticated;
-- Who and when come from the session and the database. A check is never changed or removed.
grant insert (org_id, audit_id) on public.edit_reviews to authenticated;

create policy edit_reviews_select on public.edit_reviews
  for select to authenticated
  using (public.is_org_owner(org_id));

create policy edit_reviews_insert on public.edit_reviews
  for insert to authenticated
  with check (
    public.is_org_owner(org_id)
    and checked_by = auth.uid()
    and exists (select 1 from public.edit_events e
                 where e.audit_id = edit_reviews.audit_id and e.org_id = edit_reviews.org_id)
  );

create trigger edit_reviews_audit
  after insert or update or delete on public.edit_reviews
  for each row execute function public.write_audit();

-- A check goes when the retention purge removes its audit event.
create function public.expire_edit_reviews()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  delete from public.edit_reviews r using purged p where r.audit_id = p.id;
  return null;
end;
$$;

revoke all on function public.expire_edit_reviews() from public, anon, authenticated;

create trigger audit_log_expire_edit_reviews
  after delete on public.audit_log
  referencing old table as purged
  for each statement execute function public.expire_edit_reviews();

-- The queue: every edit, with its check when there is one.
create view public.edit_review_queue
with (security_invoker = true) as
select e.*, r.checked_by, r.checked_at
from public.edit_events e
left join public.edit_reviews r on r.audit_id = e.audit_id;

revoke all on public.edit_review_queue from public, anon, authenticated;
grant select on public.edit_review_queue to authenticated;
