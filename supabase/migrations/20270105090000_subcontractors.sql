-- Subcontractors and work orders. An add-on (ADR-092, key 'subcontractors'). Issue #478.
-- Owner: Manish.
--
--   subcontractors             name, phone, work types
--   work_orders                work at one site: type, quantity, unit. Never edited
--   work_order_rates           the order's rate, apart so hidden amounts keep the order readable
--   work_entries               append-only: quantity done, date. A mistake is a reversal row
--   subcontractor_payments     append-only: which cash book entry paid which subcontractor
--   work_entry_photos          up to 3 photos of one entry, in a private bucket
--
-- Writers: apply_work_order, apply_work_entry, record_subcontractor_payment (the money goes
-- through the cash book's apply_cash_entry), sync_work_entries and sync_work_entry_photos.
-- Published reads: work_order_progress, work_entry_lines, subcontractor_payment_lines,
-- subcontractor_balances. Billed and the balance are worked out, never stored.
--
-- Every write path asks module_enabled; reads do not. sync_push, minimize_audit_snapshot and
-- purge_closed_tenant are 20270104090000, each with only the new names added.

-- ------------------------------------------------------------------- tables
create table public.subcontractors (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations (id) on delete restrict,
  name       text not null check (name = btrim(name) and char_length(name) between 1 and 100),
  phone      text check (phone is null or (phone = btrim(phone) and char_length(phone) between 1 and 20)),
  work_types text check (work_types is null or (work_types = btrim(work_types) and char_length(work_types) between 1 and 200)),
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  constraint subcontractors_id_org_key unique (id, org_id)
);
create unique index subcontractors_org_name_idx on public.subcontractors (org_id, lower(name));

create table public.work_orders (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null,
  site_id          uuid not null,
  subcontractor_id uuid not null,
  work_type        text not null check (work_type = btrim(work_type) and char_length(work_type) between 1 and 80),
  quantity         numeric(12, 3) not null check (quantity > 0 and quantity <= 1000000),
  unit             text not null check (unit = btrim(unit) and char_length(unit) between 1 and 20),
  created_by       uuid not null references auth.users (id),
  created_at       timestamptz not null default now(),

  constraint work_orders_site_fk foreign key (site_id, org_id) references public.sites (id, org_id),
  constraint work_orders_subcontractor_fk foreign key (subcontractor_id, org_id)
    references public.subcontractors (id, org_id),
  constraint work_orders_place_key unique (id, site_id, org_id)
);
create index work_orders_site_idx on public.work_orders (site_id);
create index work_orders_subcontractor_idx on public.work_orders (subcontractor_id);

create table public.work_order_rates (
  -- The order's own id.
  id         uuid primary key,
  org_id     uuid not null,
  site_id    uuid not null,
  -- Whole paise for one unit. At most 1 crore rupees.
  rate_paise bigint not null check (rate_paise > 0 and rate_paise <= 1000000000),
  created_at timestamptz not null default now(),
  constraint work_order_rates_order_fk foreign key (id, site_id, org_id)
    references public.work_orders (id, site_id, org_id)
);

create table public.work_entries (
  -- Made on the phone, so a replayed push lands on the same row.
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null,
  site_id       uuid not null,
  work_order_id uuid not null,
  entry_date    date not null,
  quantity      numeric(12, 3) not null check (quantity > 0 and quantity <= 1000000),
  note          text check (note is null or (note = btrim(note) and char_length(note) between 1 and 300)),
  -- Null for work done; the entry it cancels for a reversal.
  reverses_id   uuid,
  recorded_by   uuid not null references auth.users (id),
  created_at    timestamptz not null default now(),

  constraint work_entries_order_fk foreign key (work_order_id, site_id, org_id)
    references public.work_orders (id, site_id, org_id),
  -- A reversal repeats the order, day and quantity, so the totals net out exactly.
  constraint work_entries_row_key unique (id, work_order_id, entry_date, quantity),
  constraint work_entries_reverses_fk foreign key (reverses_id, work_order_id, entry_date, quantity)
    references public.work_entries (id, work_order_id, entry_date, quantity),
  constraint work_entries_reverses_once unique (reverses_id),
  constraint work_entries_place_key unique (id, site_id, org_id)
);
create index work_entries_order_idx on public.work_entries (work_order_id);
create index work_entries_site_idx on public.work_entries (site_id, entry_date);

create table public.subcontractor_payments (
  -- The cash book entry's id.
  id               uuid primary key references public.cash_entries (id) on delete restrict,
  org_id           uuid not null,
  site_id          uuid not null,
  subcontractor_id uuid not null,
  recorded_by      uuid not null references auth.users (id),
  created_at       timestamptz not null default now(),
  constraint subcontractor_payments_site_fk foreign key (site_id, org_id) references public.sites (id, org_id),
  constraint subcontractor_payments_subcontractor_fk foreign key (subcontractor_id, org_id)
    references public.subcontractors (id, org_id)
);
create index subcontractor_payments_subcontractor_idx on public.subcontractor_payments (subcontractor_id);
create index subcontractor_payments_site_idx on public.subcontractor_payments (site_id);

create table public.work_entry_photos (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null,
  site_id      uuid not null,
  entry_id     uuid not null,
  storage_path text not null unique,
  -- The same limits as the bucket below.
  size_bytes   integer not null check (size_bytes between 1 and 10485760),
  content_type text not null check (content_type in ('image/jpeg', 'image/png', 'image/webp')),
  uploaded_by  uuid not null default auth.uid() references auth.users (id),
  created_at   timestamptz not null default now(),

  constraint work_entry_photos_entry_fk foreign key (entry_id, site_id, org_id)
    references public.work_entries (id, site_id, org_id),
  -- <org>/<site>/<entry>/<photo>.<ext>, so a file cannot be filed elsewhere.
  constraint work_entry_photos_path_shape check (
    storage_path = org_id::text || '/' || site_id::text || '/' || entry_id::text || '/' || id::text || '.'
                   || case content_type when 'image/jpeg' then 'jpg' when 'image/png' then 'png' else 'webp' end
  )
);
create index work_entry_photos_entry_idx on public.work_entry_photos (entry_id);

-- -------------------------------------------------------------- append-only
-- Refused even for the table owner. Only the tenant purge may delete.
create function public.block_subcontract_mutation()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE' and auth.uid() is null then
    if public.tenant_retention_delete_allowed(old.org_id, 'purge') then return old; end if;
  end if;
  raise exception '% is append-only: % is not allowed', tg_table_name, tg_op using errcode = '42501';
end;
$$;
revoke all on function public.block_subcontract_mutation() from public, anon, authenticated;

create trigger work_orders_block_mutation before update or delete on public.work_orders
  for each row execute function public.block_subcontract_mutation();
create trigger work_orders_block_truncate before truncate on public.work_orders
  for each statement execute function public.block_subcontract_mutation();
create trigger work_order_rates_block_mutation before update or delete on public.work_order_rates
  for each row execute function public.block_subcontract_mutation();
create trigger work_order_rates_block_truncate before truncate on public.work_order_rates
  for each statement execute function public.block_subcontract_mutation();
create trigger work_entries_block_mutation before update or delete on public.work_entries
  for each row execute function public.block_subcontract_mutation();
create trigger work_entries_block_truncate before truncate on public.work_entries
  for each statement execute function public.block_subcontract_mutation();
create trigger subcontractor_payments_block_mutation before update or delete on public.subcontractor_payments
  for each row execute function public.block_subcontract_mutation();
create trigger subcontractor_payments_block_truncate before truncate on public.subcontractor_payments
  for each statement execute function public.block_subcontract_mutation();
create trigger work_entry_photos_block_mutation before update or delete on public.work_entry_photos
  for each row execute function public.block_subcontract_mutation();
create trigger work_entry_photos_block_truncate before truncate on public.work_entry_photos
  for each statement execute function public.block_subcontract_mutation();

-- ---------------------------------------------------------------------- RLS
alter table public.subcontractors enable row level security;
alter table public.work_orders enable row level security;
alter table public.work_order_rates enable row level security;
alter table public.work_entries enable row level security;
alter table public.subcontractor_payments enable row level security;
alter table public.work_entry_photos enable row level security;

revoke all on public.subcontractors, public.work_orders, public.work_order_rates, public.work_entries,
  public.subcontractor_payments, public.work_entry_photos from public, anon, authenticated;
grant select on public.subcontractors, public.work_orders, public.work_order_rates, public.work_entries,
  public.subcontractor_payments, public.work_entry_photos to authenticated;
grant insert (org_id, name, phone, work_types) on public.subcontractors to authenticated;
grant update (name, phone, work_types) on public.subcontractors to authenticated;
grant insert (id, org_id, site_id, entry_id, storage_path, size_bytes, content_type)
  on public.work_entry_photos to authenticated;

create policy subcontractors_select on public.subcontractors
  for select to authenticated using (public.is_org_member(org_id));
create policy subcontractors_insert on public.subcontractors
  for insert to authenticated
  with check (created_by = auth.uid() and public.can_manage_sites(org_id)
              and public.module_enabled(org_id, 'subcontractors'));
create policy subcontractors_update on public.subcontractors
  for update to authenticated
  using (public.can_manage_sites(org_id) and public.module_enabled(org_id, 'subcontractors'))
  with check (public.can_manage_sites(org_id) and public.module_enabled(org_id, 'subcontractors'));

create policy work_orders_select on public.work_orders
  for select to authenticated using (public.has_site_access(site_id));
create policy work_entries_select on public.work_entries
  for select to authenticated using (public.has_site_access(site_id));

-- The rate: whoever set the order up, or reads the site's money.
create policy work_order_rates_select on public.work_order_rates
  for select to authenticated
  using (public.can_review_site(site_id) or (public.can_view_wages(org_id) and public.has_site_access(site_id)));
create policy work_order_rates_hide_amounts on public.work_order_rates
  as restrictive for select to authenticated using (public.can_see_amounts(org_id));

create policy subcontractor_payments_select on public.subcontractor_payments
  for select to authenticated using (public.can_view_wages(org_id) and public.has_site_access(site_id));
create policy subcontractor_payments_hide_amounts on public.subcontractor_payments
  as restrictive for select to authenticated using (public.can_see_amounts(org_id));

create policy work_entry_photos_select on public.work_entry_photos
  for select to authenticated
  using (exists (select 1 from public.work_entries e where e.id = work_entry_photos.entry_id));
-- Only the person who recorded the work adds its photos.
create policy work_entry_photos_insert on public.work_entry_photos
  for insert to authenticated
  with check (
    uploaded_by = auth.uid()
    and public.module_enabled(org_id, 'subcontractors')
    and exists (select 1 from public.work_entries e
                 where e.id = work_entry_photos.entry_id and e.recorded_by = auth.uid() and e.reverses_id is null)
  );

create function public.work_entry_photos_check_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.entry_id::text, 0));
  if (select count(*) from public.work_entry_photos p where p.entry_id = new.entry_id) > 3 then
    raise exception 'a work entry has at most 3 photos' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.work_entry_photos_check_limit() from public, anon, authenticated;
create trigger work_entry_photos_check_limit after insert on public.work_entry_photos
  for each row execute function public.work_entry_photos_check_limit();

create trigger subcontractors_audit after insert or update or delete on public.subcontractors
  for each row execute function public.write_audit();
create trigger work_orders_audit after insert or update or delete on public.work_orders
  for each row execute function public.write_audit();
create trigger work_order_rates_audit after insert or update or delete on public.work_order_rates
  for each row execute function public.write_audit();
create trigger work_entries_audit after insert or update or delete on public.work_entries
  for each row execute function public.write_audit();
create trigger subcontractor_payments_audit after insert or update or delete on public.subcontractor_payments
  for each row execute function public.write_audit();
create trigger work_entry_photos_audit after insert or update or delete on public.work_entry_photos
  for each row execute function public.write_audit();

-- ------------------------------------------------------------------- bucket
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('work-entry-photos', 'work-entry-photos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public             = false,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- No update or delete policy: no client can replace or remove a stored photo.
create policy work_entry_photos_objects_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'work-entry-photos'
    and exists (select 1 from public.work_entry_photos p
                 where p.storage_path = storage.objects.name and p.uploaded_by = auth.uid())
  );
create policy work_entry_photos_objects_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'work-entry-photos'
    and exists (select 1 from public.work_entry_photos p where p.storage_path = storage.objects.name)
  );

-- ---------------------------------------------------------- published reads
-- rate_paise and total_paise are null for a caller who may not read the rate.
create view public.work_order_progress with (security_invoker = true) as
select o.id, o.org_id, o.site_id, o.subcontractor_id, s.name as subcontractor_name, o.work_type, o.unit,
       o.quantity, d.done_quantity, d.done_quantity > o.quantity as over_quantity,
       r.rate_paise, round(o.quantity * r.rate_paise)::bigint as total_paise, o.created_at
  from public.work_orders o
  join public.subcontractors s on s.id = o.subcontractor_id
  left join public.work_order_rates r on r.id = o.id
  cross join lateral (
    select coalesce(sum(case when e.reverses_id is null then e.quantity else -e.quantity end), 0) as done_quantity
      from public.work_entries e
     where e.work_order_id = o.id
  ) d;

create view public.work_entry_lines with (security_invoker = true) as
select e.id, e.org_id, e.site_id, e.work_order_id, o.subcontractor_id, o.work_type, o.unit,
       e.entry_date, e.quantity, e.note, e.reverses_id, e.recorded_by, e.created_at,
       exists (select 1 from public.work_entries x where x.reverses_id = e.id) as cancelled,
       round(e.quantity * r.rate_paise)::bigint as amount_paise
  from public.work_entries e
  join public.work_orders o on o.id = e.work_order_id
  left join public.work_order_rates r on r.id = o.id;

create view public.subcontractor_payment_lines with (security_invoker = true) as
select p.id, p.org_id, p.site_id, p.subcontractor_id, c.entry_date, c.amount_paise, c.note,
       exists (select 1 from public.cash_entries r where r.reverses_id = c.id) as cancelled
  from public.subcontractor_payments p
  join public.cash_entries c on c.id = p.id;

-- Only for a caller who reads payments: billed without paid would be a wrong balance.
create view public.subcontractor_balances with (security_invoker = true) as
with billed as (
  select l.org_id, l.site_id, l.subcontractor_id,
         sum(case when l.reverses_id is null then l.amount_paise else -l.amount_paise end) as paise
    from public.work_entry_lines l
   group by l.org_id, l.site_id, l.subcontractor_id
), paid as (
  select p.org_id, p.site_id, p.subcontractor_id,
         sum(case when p.cancelled then 0 else p.amount_paise end) as paise
    from public.subcontractor_payment_lines p
   group by p.org_id, p.site_id, p.subcontractor_id
)
select org_id, site_id, subcontractor_id,
       coalesce(b.paise, 0)::bigint as billed_paise,
       coalesce(p.paise, 0)::bigint as paid_paise,
       (coalesce(b.paise, 0) - coalesce(p.paise, 0))::bigint as balance_paise
  from billed b
  full join paid p using (org_id, site_id, subcontractor_id)
 where public.can_view_wages(org_id) and public.can_see_amounts(org_id);

revoke all on public.work_order_progress, public.work_entry_lines, public.subcontractor_payment_lines,
  public.subcontractor_balances from public, anon, authenticated;
grant select on public.work_order_progress, public.work_entry_lines, public.subcontractor_payment_lines,
  public.subcontractor_balances to authenticated;

-- ---------------------------------------------------------- apply_work_order
create function public.apply_work_order(
  p_id               uuid,
  p_site_id          uuid,
  p_subcontractor_id uuid,
  p_work_type        text,
  p_quantity         numeric,
  p_unit             text,
  p_rate_paise       bigint
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid    uuid := auth.uid();
  v_type   text := nullif(btrim(p_work_type), '');
  v_unit   text := nullif(btrim(p_unit), '');
  v_org_id uuid;
  v_status text;
  v_old    public.work_orders%rowtype;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  select d.org_id, d.status into v_org_id, v_status from public.site_directory d where d.id = p_site_id;
  if v_org_id is null or not public.can_review_site(p_site_id) then
    raise exception 'not permitted to set up a work order at this site' using errcode = '42501';
  end if;
  if p_id is null or v_type is null or v_unit is null or p_rate_paise is null
     or p_quantity is null or p_quantity <> round(p_quantity, 3) then
    raise exception 'an id, work type, quantity, unit and rate are required' using errcode = '22023';
  end if;

  select * into v_old from public.work_orders where id = p_id;
  if found then
    if v_old.created_by = v_uid and v_old.site_id = p_site_id and v_old.subcontractor_id = p_subcontractor_id
       and v_old.work_type = v_type and v_old.quantity = p_quantity and v_old.unit = v_unit
       and exists (select 1 from public.work_order_rates r where r.id = p_id and r.rate_paise = p_rate_paise) then
      return;
    end if;
    raise exception 'work order % already exists with different content', p_id using errcode = '23505';
  end if;

  if not public.module_enabled(v_org_id, 'subcontractors') then
    raise exception 'subcontractors are switched off' using errcode = 'PS411';
  end if;
  if v_status = 'archived' then
    raise exception 'site % is archived', p_site_id using errcode = '55000';
  end if;
  -- A subcontractor of another organisation fails work_orders_subcontractor_fk.
  insert into public.work_orders (id, org_id, site_id, subcontractor_id, work_type, quantity, unit, created_by)
  values (p_id, v_org_id, p_site_id, p_subcontractor_id, v_type, p_quantity, v_unit, v_uid);
  insert into public.work_order_rates (id, org_id, site_id, rate_paise)
  values (p_id, v_org_id, p_site_id, p_rate_paise);
end;
$$;
revoke all on function public.apply_work_order(uuid, uuid, uuid, text, numeric, text, bigint) from public, anon;
grant execute on function public.apply_work_order(uuid, uuid, uuid, text, numeric, text, bigint) to authenticated;

-- ---------------------------------------------------------- apply_work_entry
-- Work above the order's quantity is accepted: it happened. The reads flag it.
create function public.apply_work_entry(
  p_id            uuid,
  p_work_order_id uuid,
  p_entry_date    date,
  p_quantity      numeric,
  p_note          text default null,
  p_reverses_id   uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid    uuid := auth.uid();
  v_note   text := nullif(btrim(p_note), '');
  v_order  public.work_orders%rowtype;
  v_status text;
  v_old    public.work_entries%rowtype;
  v_target public.work_entries%rowtype;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_id is null or p_quantity is null or p_quantity <> round(p_quantity, 3) then
    raise exception 'an id and a quantity with at most 3 decimals are required' using errcode = '22023';
  end if;

  -- A replay of the caller's own record is answered before any permission check.
  select * into v_old from public.work_entries where id = p_id;
  if found and v_old.recorded_by = v_uid and v_old.work_order_id = p_work_order_id
     and v_old.entry_date = p_entry_date and v_old.quantity = p_quantity
     and v_old.note is not distinct from v_note and v_old.reverses_id is not distinct from p_reverses_id then
    return;
  end if;

  select * into v_order from public.work_orders where id = p_work_order_id;
  if not found
     or not (public.can_record_on_site(v_order.site_id) or public.can_review_site(v_order.site_id)) then
    raise exception 'not permitted to record work on this order' using errcode = '42501';
  end if;
  if v_old.id is not null then
    raise exception 'work entry % already exists with different content', p_id using errcode = '23505';
  end if;
  if not public.module_enabled(v_order.org_id, 'subcontractors') then
    raise exception 'subcontractors are switched off' using errcode = 'PS411';
  end if;

  select d.status into v_status from public.site_directory d where d.id = v_order.site_id;
  if v_status = 'archived' then
    raise exception 'site % is archived', v_order.site_id using errcode = '55000';
  end if;
  -- India is ahead of UTC, so the local "today" is at most UTC today + 1.
  if p_entry_date is null or p_entry_date > (now() at time zone 'utc')::date + 1 then
    raise exception 'entry_date is missing or in the future' using errcode = '22023';
  end if;
  perform public.check_backdate_limit(v_order.site_id, p_entry_date);

  if p_reverses_id is not null then
    select * into v_target from public.work_entries where id = p_reverses_id;
    if not found or v_target.work_order_id <> v_order.id or v_target.reverses_id is not null
       or v_target.entry_date <> p_entry_date or v_target.quantity <> p_quantity then
      raise exception 'work entry % cannot be reversed this way', p_reverses_id using errcode = '23514';
    end if;
    if v_target.recorded_by <> v_uid and not public.can_review_site(v_order.site_id) then
      raise exception 'only the person who recorded work, or a manager, can cancel it' using errcode = '42501';
    end if;
  end if;

  insert into public.work_entries
    (id, org_id, site_id, work_order_id, entry_date, quantity, note, reverses_id, recorded_by)
  values
    (p_id, v_order.org_id, v_order.site_id, v_order.id, p_entry_date, p_quantity, v_note, p_reverses_id, v_uid);
end;
$$;
revoke all on function public.apply_work_entry(uuid, uuid, date, numeric, text, uuid) from public, anon;
grant execute on function public.apply_work_entry(uuid, uuid, date, numeric, text, uuid) to authenticated;

-- ---------------------------------------------- record_subcontractor_payment
-- Office only. The money is a cash book entry under "other"; cancelling it there cancels the payment.
create function public.record_subcontractor_payment(
  p_id               uuid,
  p_site_id          uuid,
  p_subcontractor_id uuid,
  p_entry_date       date,
  p_amount_paise     bigint,
  p_note             text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid      uuid := auth.uid();
  v_org_id   uuid;
  v_existing public.subcontractor_payments%rowtype;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  select s.org_id into v_org_id from public.subcontractors s where s.id = p_subcontractor_id;
  if v_org_id is null
     or not (public.can_view_wages(v_org_id)
             and public.has_site_access(p_site_id)
             and public.can_see_amounts(v_org_id)) then
    raise exception 'not permitted to pay this subcontractor' using errcode = '42501';
  end if;

  select * into v_existing from public.subcontractor_payments where id = p_id;
  if found then
    if v_existing.subcontractor_id <> p_subcontractor_id then
      raise exception 'payment % already exists with different content', p_id using errcode = '23505';
    end if;
  else
    if not public.module_enabled(v_org_id, 'subcontractors') then
      raise exception 'subcontractors are switched off' using errcode = 'PS411';
    end if;
    -- A cash entry already in the book is never claimed as a payment afterwards.
    if exists (select 1 from public.cash_entries where id = p_id) then
      raise exception 'cash entry % already exists', p_id using errcode = '23505';
    end if;
  end if;

  -- A replay with a different site, day, amount or note is refused here.
  perform public.apply_cash_entry(p_id, p_site_id, p_entry_date, 'other', p_amount_paise, p_note, null, 'office');

  insert into public.subcontractor_payments (id, org_id, site_id, subcontractor_id, recorded_by)
  values (p_id, v_org_id, p_site_id, p_subcontractor_id, v_uid)
  on conflict (id) do nothing;
end;
$$;
revoke all on function public.record_subcontractor_payment(uuid, uuid, uuid, date, bigint, text) from public, anon;
grant execute on function public.record_subcontractor_payment(uuid, uuid, uuid, date, bigint, text) to authenticated;

-- ------------------------------------------------------------ sync handlers
-- work_entries payload: site_id, work_order_id, entry_date, quantity, note. A phone only adds work.
create function public.sync_work_entries(p_record_id uuid, p_payload jsonb)
returns public.sync_result
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_bad_field text;
begin
  select f.key into v_bad_field
    from (values ('work_order_id', array['string']),
                 ('entry_date',    array['string']),
                 ('quantity',      array['number']),
                 ('note',          array['string', 'null'])) as f (key, types)
   where coalesce(jsonb_typeof(p_payload -> f.key), 'null') <> all (f.types)
   limit 1;
  if v_bad_field is not null then
    raise exception 'payload field % is missing or has the wrong type', v_bad_field using errcode = '22023';
  end if;

  perform public.apply_work_entry(
    p_record_id, (p_payload ->> 'work_order_id')::uuid, (p_payload ->> 'entry_date')::date,
    (p_payload ->> 'quantity')::numeric, p_payload ->> 'note');
  return ('accepted', null)::public.sync_result;
end;
$$;
revoke all on function public.sync_work_entries(uuid, jsonb) from public, anon;
grant execute on function public.sync_work_entries(uuid, jsonb) to authenticated;

-- Tells "yours, but you lost the site" (rejected) from "not here yet" (retry).
create function public.is_own_work_entry(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.work_entries e where e.id = p_id and e.recorded_by = auth.uid())
$$;
revoke all on function public.is_own_work_entry(uuid) from public, anon;
grant execute on function public.is_own_work_entry(uuid) to authenticated;

create function public.sync_work_entry_photos(p_record_id uuid, p_payload jsonb)
returns public.sync_result
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_bad_field text;
  v_entry     uuid;
  v_path      text;
  v_size      integer;
  v_type      text;
  v_site      uuid;
  v_org       uuid;
  v_existing  public.work_entry_photos;
begin
  select f.key into v_bad_field
    from (values ('entry_id',     array['string']),
                 ('storage_path', array['string']),
                 ('size_bytes',   array['number']),
                 ('content_type', array['string'])) as f (key, types)
   where coalesce(jsonb_typeof(p_payload -> f.key), 'null') <> all (f.types)
   limit 1;
  if v_bad_field is not null then
    raise exception 'payload field % is missing or has the wrong type', v_bad_field using errcode = '22023';
  end if;

  v_entry := (p_payload ->> 'entry_id')::uuid;
  v_path  := p_payload ->> 'storage_path';
  v_size  := (p_payload ->> 'size_bytes')::integer;
  v_type  := p_payload ->> 'content_type';

  select * into v_existing from public.work_entry_photos where id = p_record_id;
  if not found then
    -- Under the caller's RLS: the entry's site and organisation are the photo's.
    select e.site_id, e.org_id into v_site, v_org from public.work_entries e where e.id = v_entry;
    if not found then
      if public.is_own_work_entry(v_entry) then
        raise exception 'not permitted to add this photo' using errcode = '42501';
      end if;
      -- The phone sends an entry before its photos, so it is on its way.
      raise exception 'the work entry has not arrived yet' using errcode = '23503';
    end if;
    if not public.module_enabled(v_org, 'subcontractors') then
      raise exception 'subcontractors are switched off' using errcode = 'PS411';
    end if;

    insert into public.work_entry_photos (id, org_id, site_id, entry_id, storage_path, size_bytes, content_type)
    values (p_record_id, v_org, v_site, v_entry, v_path, v_size, v_type)
    on conflict (id) do nothing;
    if found then
      return ('accepted', null)::public.sync_result;
    end if;
    -- Lost a race with the same id.
    select * into v_existing from public.work_entry_photos where id = p_record_id;
  end if;

  if (v_existing.uploaded_by, v_existing.entry_id, v_existing.storage_path, v_existing.size_bytes, v_existing.content_type)
     is distinct from (auth.uid(), v_entry, v_path, v_size, v_type) then
    raise exception 'photo % already holds other content', p_record_id using errcode = '23505';
  end if;
  return ('accepted', null)::public.sync_result;
end;
$$;
revoke all on function public.sync_work_entry_photos(uuid, jsonb) from public, anon;
grant execute on function public.sync_work_entry_photos(uuid, jsonb) to authenticated;

-- ----------------------------------------------------------- the phone's push
create or replace function public.sync_push(p_batch jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  -- The field entities (FEATURES.md, technical design §8). Adding one is a
  -- handler plus one entry here, never a new branch of logic (IMPROVEMENTS #4).
  c_entities constant text[] := array[
    'site_visits', 'attendance_days', 'attendance_entries', 'attendance_corrections',
    'daily_reports', 'report_photos',
    'material_transactions', 'worker_advances', 'cash_entries', 'material_requests',
    'parties', 'party_entries', 'payment_requests', 'money_photos',
    'material_request_photos', 'material_request_receipts', 'store_movements',
    'work_entries', 'work_entry_photos'
  ];
  c_max_records constant int := 100;

  v_records      jsonb;
  v_record       jsonb;
  v_entity       text;
  v_record_id    uuid;
  v_result       public.sync_result;
  v_results      jsonb := '[]'::jsonb;
  v_rate_limited boolean := false;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  -- 1. Rate limit, once per call, before anything else, so a malformed call
  --    still counts. Only PT429 means "slow down". Any other error, including
  --    the function being missing, fails the whole call: there is no skip.
  begin
    perform public.enforce_rate_limit('sync_push', 120, interval '1 minute');
  exception when sqlstate 'PT429' then
    v_rate_limited := true;
  end;

  -- 2. The envelope. A bad one is a phone bug, answered as a normal response
  --    rather than raised, so the rate-limit increment above is not rolled back.
  if jsonb_typeof(p_batch) is distinct from 'object' then
    return public.sync_push_envelope_error('not_an_object');
  end if;
  if p_batch -> 'version' is distinct from to_jsonb(1) then
    return public.sync_push_envelope_error('unsupported_version');
  end if;
  if jsonb_typeof(p_batch -> 'device_id') is distinct from 'string'
     or char_length(p_batch ->> 'device_id') not between 1 and 64 then
    return public.sync_push_envelope_error('invalid_device_id');
  end if;

  v_records := p_batch -> 'records';
  if jsonb_typeof(v_records) is distinct from 'array' then
    return public.sync_push_envelope_error('records_not_an_array');
  end if;
  if jsonb_array_length(v_records) > c_max_records then
    return public.sync_push_envelope_error('too_many_records');
  end if;
  if exists (
    select 1 from jsonb_array_elements(v_records) as r (item)
    where jsonb_typeof(item) is distinct from 'object'
       or jsonb_typeof(item -> 'entity') is distinct from 'string'
       or jsonb_typeof(item -> 'record_id') is distinct from 'string'
  ) then
    return public.sync_push_envelope_error('invalid_record_shape');
  end if;
  -- The outbox is keyed on (entity, record_id), so one batch never holds the
  -- same key twice. Two answers for one outbox row would be ambiguous.
  if exists (
    select 1 from jsonb_array_elements(v_records) as r (item)
    group by item ->> 'entity', lower(item ->> 'record_id')
    having count(*) > 1
  ) then
    return public.sync_push_envelope_error('duplicate_record');
  end if;

  -- 3. One verdict per record, in request order. Each record runs in its own
  --    sub-transaction, so one bad record never blocks or undoes another.
  for v_record in
    select r.item from jsonb_array_elements(v_records) with ordinality as r (item, n)
    order by r.n
  loop
    v_entity := v_record ->> 'entity';
    v_result := null;

    begin
      v_record_id := (v_record ->> 'record_id')::uuid;
    exception when invalid_text_representation then
      v_record_id := null;
    end;

    -- A refused batch answers every record the same way (ADR-009): nothing in
    -- it was looked at, so nothing in it can be called rejected yet.
    if v_rate_limited then
      v_result := ('retryable_error', 'rate_limited');
    elsif v_record_id is null then
      v_result := ('rejected', 'invalid_record_id');
    elsif not (v_entity = any (c_entities)) then
      v_result := ('rejected', 'unknown_entity');
    elsif jsonb_typeof(v_record -> 'payload') is distinct from 'object' then
      v_result := ('rejected', 'invalid_payload');
    -- The phone's save date (ADR-085 M5), when it sends one, is YYYY-MM-DD and nothing else.
    elsif v_record -> 'payload' ? 'saved_on'
          and (jsonb_typeof(v_record -> 'payload' -> 'saved_on') is distinct from 'string'
               or (v_record -> 'payload' ->> 'saved_on') !~ '^\d{4}-\d{2}-\d{2}$') then
      v_result := ('rejected', 'invalid_payload');
    else
      begin
        -- v_entity is one of c_entities, and %I quotes it, so this is not
        -- injectable.
        -- The back-date check reads the phone's save date from this setting. It lives for
        -- this record only: an exception below undoes it, and an accepted record clears it.
        perform set_config('alarsio.saved_on', coalesce(v_record -> 'payload' ->> 'saved_on', ''), true);
        execute format('select * from public.%I($1, $2)', 'sync_' || v_entity)
          into v_result
          using v_record_id, v_record -> 'payload';
        perform set_config('alarsio.saved_on', '', true);

        if v_result.verdict is null then
          raise exception 'sync handler for % returned no verdict', v_entity;
        end if;
        -- Only an accepted record may leave rows behind. Raising here rolls back
        -- whatever a rejecting or conflicting handler wrote; v_result survives,
        -- because PL/pgSQL variables are not rolled back. PS001 is private to
        -- this function; nothing else may raise it.
        if v_result.verdict <> 'accepted' then
          raise sqlstate 'PS001';
        end if;
      exception
        when sqlstate 'PS001' then
          null;
        when undefined_function then
          v_result := ('retryable_error', 'handler_unavailable');
        when insufficient_privilege then
          v_result := ('rejected', 'permission_denied');
        when check_violation or not_null_violation or data_exception then
          v_result := ('rejected', 'invalid_input');
        when unique_violation then
          v_result := ('conflict', 'duplicate');
        when foreign_key_violation then
          v_result := ('retryable_error', 'missing_parent');
        when serialization_failure or deadlock_detected or lock_not_available then
          v_result := ('retryable_error', 'busy');
        -- A guard refused a move the record's state does not allow, such as
        -- submitted back to draft (Daily Reporting) or a new assignment on an
        -- archived site (Sites). Sending it again cannot help. This must come
        -- after the lock clause above: a code ending in 000 matches its whole
        -- class, so this also catches 55P03 if it is reached first.
        when sqlstate '55000' then
          v_result := ('rejected', 'invalid_state');
        -- A lock trigger refused a write to a record a manager has already approved
        -- (Attendance's approved-day lock, agreed on #13). The phone is stale, and
        -- sending the same record again can only be refused again, so this is a
        -- conflict, never a retry. Only this exact code: PS409 shares no class with
        -- another clause (only a code ending in 000 matches a whole class), and the
        -- internal PS001 above is matched exactly, so the order is safe.
        when sqlstate 'PS409' then
          v_result := ('conflict', 'locked');
        -- The write is outside the user's back-date edit window (ADR-085 M5). Sending it
        -- again cannot help, so it is a refusal, not a retry.
        when sqlstate 'PS410' then
          v_result := ('rejected', 'outside_edit_window');
        -- The owner has switched this add-on off (ADR-092 N5). The phone keeps the record and
        -- sends it again once the module is back on.
        when sqlstate 'PS411' then
          v_result := ('rejected', 'module_off');
        when others then
          v_result := ('retryable_error', 'server_error');
      end;
    end if;

    v_results := v_results || jsonb_build_object(
      'entity',    v_entity,
      'record_id', v_record ->> 'record_id',
      'verdict',   v_result.verdict,
      'reason',    v_result.reason
    );
  end loop;

  return jsonb_build_object('results', v_results);
end;
$$;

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
      'geofence_radius_m', 'rate_paise', 'latitude', 'longitude', 'check_in_lat', 'check_in_lng', 'check_out_lat', 'check_out_lng'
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
        'item_id', 'issue_id', 'subcontractor_id', 'work_order_id', 'entry_id')
      and value #>> '{}' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    ) or (
      key in ('created_at', 'updated_at', 'archived_at', 'assigned_at', 'unassigned_at', 'added_at', 'edited_at',
        'reviewed_at', 'submitted_at', 'accepted_at', 'revoked_at', 'requested_at', 'locked_at', 'reopened_at',
        'anonymized_at', 'check_in_at', 'check_out_at', 'expires_at', 'occurred_at', 'calculated_at',
        'consent_recorded_at', 'attendance_date', 'report_date', 'entry_date', 'work_date', 'occurred_on',
        'paid_on', 'start_date', 'end_date', 'due_on', 'effective_from', 'week_start')
      and value #>> '{}' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}(T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,6})?(Z|[+-][0-9]{2}:[0-9]{2})?)?$'
    ) or (
      key in ('status', 'approval_status', 'review_status', 'old_status', 'new_status', 'snapshot_status')
      and value #>> '{}' in ('draft', 'submitted', 'reviewed', 'rejected', 'pending', 'approved', 'open', 'locked',
        'planned', 'active', 'inactive', 'paused', 'completed', 'archived', 'present', 'absent', 'half_day', 'leave')
    ) or (key = 'role' and value #>> '{}' in ('owner', 'project_manager', 'supervisor', 'accountant'))
      or (key = 'pay_type' and value #>> '{}' in ('daily', 'hourly'))
      or (key = 'kind' and value #>> '{}' in ('opening', 'receipt', 'usage', 'adjustment',
        'add', 'issue', 'return', 'adjust'))
      or (key = 'condition' and value #>> '{}' in ('good', 'damaged', 'lost'))
      or (key = 'category' and value #>> '{}' in ('received', 'wages', 'material', 'transport', 'food', 'other'))
      or (key = 'module' and value #>> '{}' in ('other_expenses', 'material_requests', 'subcontractors', 'store',
        'vehicles', 'team_tasks', 'company_invoice', 'employee_documents'))
    else false
  end
$$;

-- --------------------------------------- a closed tenant's subcontractors go too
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
    'work-entry-photos')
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
  delete from public.work_entry_photos where org_id = p_org_id;
  delete from public.work_entries where org_id = p_org_id and reverses_id is not null;
  delete from public.work_entries where org_id = p_org_id;
  delete from public.work_order_rates where org_id = p_org_id;
  delete from public.work_orders where org_id = p_org_id;
  delete from public.subcontractor_payments where org_id = p_org_id;
  delete from public.subcontractors where org_id = p_org_id;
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
