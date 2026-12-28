-- Site cash book: other expenses, an add-on (ADR-092, issue #475). Owner: Nikhil, built by Manish.
--
-- An expense is a cash entry with category 'other', a head (ration, water, ...) and, if the
-- supervisor gives them, a quantity and a rate. It stays in the cash book, so apply_cash_entry()
-- is still the only writer and the box, the statement and the back-date limit need no change.
--
-- Every function below is its newest version with the expense added: apply_cash_entry from
-- 20261222120000, sync_money_photos from 20261225110000, purge_closed_tenant from 20261228090000.
-- sync_push is not rebuilt: it already sends cash entries through and answers PS411.

-- ------------------------------------------------------------ custom heads
create table public.expense_heads (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations (id),
  -- The default heads and the cash categories are taken, so a total never mixes the two.
  name       text not null check (name = btrim(name) and char_length(name) between 1 and 40
    and lower(name) not in ('ration', 'water', 'tea', 'electricity', 'repairs',
      'received', 'wages', 'material', 'transport', 'food', 'other', 'advance')),
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now()
);

create unique index expense_heads_name_once on public.expense_heads (org_id, lower(name));

alter table public.expense_heads enable row level security;
revoke all on public.expense_heads from public, anon, authenticated;
grant select on public.expense_heads to authenticated;

create policy expense_heads_select on public.expense_heads
  for select to authenticated
  using (public.is_org_member(org_id));

create trigger expense_heads_audit
  after insert or update or delete on public.expense_heads
  for each row execute function public.write_audit();

create function public.add_expense_head(p_org_id uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := btrim(p_name);
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_org_id is null or not public.is_org_owner(p_org_id) then
    raise exception 'only the owner can add an expense head' using errcode = '42501';
  end if;
  if not public.module_enabled(p_org_id, 'other_expenses') then
    raise exception 'other expenses are switched off' using errcode = 'PS411';
  end if;
  insert into public.expense_heads (org_id, name, created_by) values (p_org_id, v_name, auth.uid());
end;
$$;

revoke all on function public.add_expense_head(uuid, text) from public, anon;
grant execute on function public.add_expense_head(uuid, text) to authenticated;

-- ------------------------------------------------------------ cash entries
-- One column a statement: the export's table test reads them that way.
alter table public.cash_entries add column head text check (head is null or (head = btrim(head) and char_length(head) between 1 and 40));
alter table public.cash_entries add column quantity numeric(12,3) check (quantity > 0);
alter table public.cash_entries add column rate_paise bigint check (rate_paise > 0);
alter table public.cash_entries
  add constraint cash_entries_expense_shape check (
    (head is null or category = 'other')
    and (quantity is null) = (rate_paise is null)
    and (quantity is null or (head is not null and amount_paise = round(quantity * rate_paise)))
  ),
  -- Target of the composite foreign key that keeps a photo at its entry's site.
  add constraint cash_entries_place_key unique (id, site_id, org_id);

drop function public.cash_entry_matches(public.cash_entries, uuid, uuid, date, text, bigint, text, uuid, text);

-- Is this stored row exactly what the caller is sending again? A cancellation copies its head,
-- quantity and rate from the entry, so they are not compared for one.
create function public.cash_entry_matches(
  p_row          public.cash_entries,
  p_uid          uuid,
  p_site_id      uuid,
  p_entry_date   date,
  p_category     text,
  p_amount_paise bigint,
  p_note         text,
  p_reverses_id  uuid,
  p_source       text,
  p_head         text,
  p_quantity     numeric,
  p_rate_paise   bigint
)
returns boolean
language sql
immutable
set search_path = public
as $$
  select p_row.recorded_by = p_uid
     and p_row.site_id = p_site_id
     and p_row.entry_date = p_entry_date
     and p_row.category = p_category
     and p_row.amount_paise = p_amount_paise
     and p_row.note is not distinct from p_note
     and p_row.reverses_id is not distinct from p_reverses_id
     and p_row.source = p_source
     and (p_reverses_id is not null
          or (p_row.head, p_row.quantity, p_row.rate_paise) is not distinct from (p_head, p_quantity, p_rate_paise));
$$;

revoke all on function public.cash_entry_matches(public.cash_entries, uuid, uuid, date, text, bigint, text, uuid, text, text, numeric, bigint)
  from public, anon, authenticated;

drop function public.apply_cash_entry(uuid, uuid, date, text, bigint, text, uuid, text);

create function public.apply_cash_entry(
  p_id           uuid,
  p_site_id      uuid,
  p_entry_date   date,
  p_category     text,
  p_amount_paise bigint,
  p_note         text default null,
  p_reverses_id  uuid default null,
  p_source       text default 'site',
  p_head         text default null,
  p_quantity     numeric default null,
  p_rate_paise   bigint default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid      uuid := auth.uid();
  v_note     text := nullif(btrim(p_note), '');
  v_org_id   uuid;
  v_status   text;
  v_existing public.cash_entries%rowtype;
  v_target   public.cash_entries%rowtype;
  v_head     text := nullif(btrim(p_head), '');
  v_quantity numeric := p_quantity;
  v_rate     bigint := p_rate_paise;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_id is null then
    raise exception 'a cash entry id is required' using errcode = '22023';
  end if;
  if p_source is null or p_source not in ('site', 'office') then
    raise exception 'source must be site or office' using errcode = '22023';
  end if;

  -- A replay of the caller's own record is answered before any permission check, so a
  -- phone that missed the answer still hears "done". Only the author's exact record
  -- matches, so it reveals nothing.
  select * into v_existing from public.cash_entries where id = p_id;
  if found and public.cash_entry_matches(v_existing, v_uid, p_site_id, p_entry_date,
                                         p_category, p_amount_paise, v_note, p_reverses_id, p_source,
                                         v_head, v_quantity, v_rate) then
    return;
  end if;

  select d.org_id, d.status into v_org_id, v_status
    from public.site_directory d
   where d.id = p_site_id;
  if v_org_id is null
     or not ((public.can_view_wages(v_org_id) and public.has_site_access(p_site_id))
             or public.can_record_on_site(p_site_id)) then
    raise exception 'not permitted to record cash at this site' using errcode = '42501';
  end if;

  -- Money the office paid is recorded by the office: the owner, or an accountant of this site.
  if p_source = 'office'
     and not (public.can_view_wages(v_org_id) and public.has_site_access(p_site_id)) then
    raise exception 'only the owner or an accountant of this site can record an office entry'
      using errcode = '42501';
  end if;

  if v_existing.id is not null then
    raise exception 'cash entry % already exists with different content', p_id
      using errcode = '23505';
  end if;

  if v_status = 'archived' then
    raise exception 'site % is archived', p_site_id using errcode = '55000';
  end if;

  -- India is ahead of UTC, so the local "today" is at most UTC today + 1.
  if p_entry_date is null or p_entry_date > (now() at time zone 'utc')::date + 1 then
    raise exception 'entry_date is missing or in the future' using errcode = '22023';
  end if;

  -- ADR-085 M5: a back-dated entry or reversal is limited per user per site.
  perform public.check_backdate_limit(p_site_id, p_entry_date);

  if p_reverses_id is not null then
    -- A reversal cancels one entry of this site for its whole amount, on its day, in its
    -- category and with its tag. It cannot itself be cancelled.
    select * into v_target from public.cash_entries where id = p_reverses_id;
    if not found
       or v_target.site_id <> p_site_id
       or v_target.reverses_id is not null
       or v_target.entry_date <> p_entry_date
       or v_target.category <> p_category
       or v_target.amount_paise <> p_amount_paise
       or v_target.source <> p_source then
      raise exception 'cash entry % cannot be reversed this way', p_reverses_id
        using errcode = '23514';
    end if;
    -- A cancellation carries what it cancels, so callers never send it. It is a correction of
    -- the cash book, so it does not ask the switch.
    v_head := v_target.head;
    v_quantity := v_target.quantity;
    v_rate := v_target.rate_paise;
  elsif v_head is not null then
    -- ADR-092: an expense is a cash entry with a head.
    if not public.module_enabled(v_org_id, 'other_expenses') then
      raise exception 'other expenses are switched off' using errcode = 'PS411';
    end if;
    if p_category <> 'other' then
      raise exception 'an expense has the category other' using errcode = '22023';
    end if;
    if v_head not in ('ration', 'water', 'tea', 'electricity', 'repairs')
       and not exists (select 1 from public.expense_heads h where h.org_id = v_org_id and h.name = v_head) then
      raise exception 'unknown expense head' using errcode = '22023';
    end if;
  end if;

  -- A second reversal of the same entry hits cash_entries_reverses_once (23505).
  insert into public.cash_entries
    (id, org_id, site_id, entry_date, category, amount_paise, note, reverses_id, source, recorded_by,
     head, quantity, rate_paise)
  values
    (p_id, v_org_id, p_site_id, p_entry_date, p_category, p_amount_paise, v_note, p_reverses_id, p_source, v_uid,
     v_head, v_quantity, v_rate)
  on conflict (id) do nothing;

  if found then
    return;
  end if;

  -- Lost a race with the same id: a replay if it matches, a conflict if not.
  select * into v_existing from public.cash_entries where id = p_id;
  if not public.cash_entry_matches(v_existing, v_uid, p_site_id, p_entry_date,
                                   p_category, p_amount_paise, v_note, p_reverses_id, p_source,
                                         v_head, v_quantity, v_rate) then
    raise exception 'cash entry % already exists with different content', p_id
      using errcode = '23505';
  end if;
end;
$$;

revoke all on function public.apply_cash_entry(uuid, uuid, date, text, bigint, text, uuid, text, text, numeric, bigint) from public, anon;
grant execute on function public.apply_cash_entry(uuid, uuid, date, text, bigint, text, uuid, text, text, numeric, bigint) to authenticated;

-- A phone sends a head for an expense and never a source, so its entries stay 'site'.
create or replace function public.sync_cash_entries(p_record_id uuid, p_payload jsonb)
returns public.sync_result
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_bad_field text;
begin
  select f.key into v_bad_field
    from (values ('site_id',      array['string']),
                 ('entry_date',   array['string']),
                 ('category',     array['string']),
                 ('amount_paise', array['number']),
                 ('note',         array['string', 'null']),
                 ('reverses_id',  array['string', 'null']),
                 ('head',         array['string', 'null']),
                 ('quantity',     array['number', 'null']),
                 ('rate_paise',   array['number', 'null'])) as f (key, types)
   where coalesce(jsonb_typeof(p_payload -> f.key), 'null') <> all (f.types)
   limit 1;
  if v_bad_field is not null then
    raise exception 'payload field % is missing or has the wrong type', v_bad_field
      using errcode = '22023';
  end if;

  -- YYYY-MM-DD and nothing else: the cast alone would take 'today' on the server's clock.
  if (p_payload ->> 'entry_date') !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'entry_date must be YYYY-MM-DD' using errcode = '22P02';
  end if;

  perform public.apply_cash_entry(
    p_record_id,
    (p_payload ->> 'site_id')::uuid,
    (p_payload ->> 'entry_date')::date,
    p_payload ->> 'category',
    (p_payload ->> 'amount_paise')::bigint,
    p_payload ->> 'note',
    (p_payload ->> 'reverses_id')::uuid,
    'site',
    p_payload ->> 'head',
    (p_payload ->> 'quantity')::numeric,
    (p_payload ->> 'rate_paise')::bigint
  );

  return ('accepted', null)::public.sync_result;
end;
$$;

-- ------------------------------------------------------------ bill photos
alter table public.money_photos
  add column cash_entry_id uuid,
  add constraint money_photos_cash_fk foreign key (cash_entry_id, site_id, org_id)
    references public.cash_entries (id, site_id, org_id) on delete restrict,
  drop constraint money_photos_one_record,
  drop constraint money_photos_path_shape,
  add constraint money_photos_one_record check (num_nonnulls(bill_id, request_id, cash_entry_id) = 1),
  add constraint money_photos_path_shape check (
    storage_path = org_id::text || '/' || site_id::text || '/' || coalesce(bill_id, request_id, cash_entry_id)::text
                   || '/' || id::text || '.'
                   || case content_type
                        when 'image/jpeg' then 'jpg'
                        when 'image/png'  then 'png'
                        else 'webp'
                      end
  );

create index money_photos_cash_idx on public.money_photos (cash_entry_id) where cash_entry_id is not null;
grant insert (cash_entry_id) on public.money_photos to authenticated;

create or replace function public.money_photos_check_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(coalesce(new.bill_id, new.request_id, new.cash_entry_id)::text, 0));
  if (select count(*) from public.money_photos p
       where p.bill_id = new.bill_id or p.request_id = new.request_id
          or p.cash_entry_id = new.cash_entry_id) > 3 then
    raise exception 'a bill or request has at most 3 photos' using errcode = '23514';
  end if;
  return new;
end;
$$;

create or replace function public.is_own_money_record(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.party_entries e where e.id = p_id and e.recorded_by = auth.uid())
      or exists (select 1 from public.payment_requests r where r.id = p_id and r.requested_by = auth.uid())
      or exists (select 1 from public.cash_entries c where c.id = p_id and c.recorded_by = auth.uid())
$$;

create or replace function public.my_money_record(p_id uuid)
returns table (org_id uuid, site_id uuid)
language sql
stable
security definer
set search_path = public
as $$
  select m.org_id, m.site_id
    from (select e.org_id, e.site_id from public.party_entries e
           where e.id = p_id and e.recorded_by = auth.uid() and e.kind = 'bill' and e.reverses_id is null
          union all
          select r.org_id, r.site_id from public.payment_requests r
           where r.id = p_id and r.requested_by = auth.uid()
          union all
          select c.org_id, c.site_id from public.cash_entries c
           where c.id = p_id and c.recorded_by = auth.uid() and c.head is not null and c.reverses_id is null) m
   where (public.can_view_wages(m.org_id) and public.has_site_access(m.site_id))
      or public.can_record_on_site(m.site_id)
$$;

drop policy money_photos_insert on public.money_photos;
create policy money_photos_insert on public.money_photos
  for insert to authenticated
  with check (
    uploaded_by = auth.uid()
    and exists (select 1 from public.my_money_record(
      coalesce(money_photos.bill_id, money_photos.request_id, money_photos.cash_entry_id)))
  );

drop policy money_photos_select on public.money_photos;
create policy money_photos_select on public.money_photos
  for select to authenticated
  using (
    exists (select 1 from public.party_entries e where e.id = money_photos.bill_id)
    or exists (select 1 from public.payment_requests r where r.id = money_photos.request_id)
    or exists (select 1 from public.cash_entries c where c.id = money_photos.cash_entry_id)
    or (uploaded_by = auth.uid() and not public.can_see_amounts(org_id))
  );

create or replace function public.sync_money_photos(p_record_id uuid, p_payload jsonb)
returns public.sync_result
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_bad_field text;
  v_bill      uuid;
  v_request   uuid;
  v_cash      uuid;
  v_record    uuid;
  v_path      text;
  v_size      integer;
  v_type      text;
  v_site      uuid;
  v_org       uuid;
  v_existing  public.money_photos;
begin
  select f.key into v_bad_field
    from (values ('bill_id',      array['string', 'null']),
                 ('request_id',   array['string', 'null']),
                 ('cash_entry_id', array['string', 'null']),
                 ('storage_path', array['string']),
                 ('size_bytes',   array['number']),
                 ('content_type', array['string'])) as f (key, types)
   where coalesce(jsonb_typeof(p_payload -> f.key), 'null') <> all (f.types)
   limit 1;
  if v_bad_field is not null then
    raise exception 'payload field % is missing or has the wrong type', v_bad_field
      using errcode = '22023';
  end if;

  v_bill    := (p_payload ->> 'bill_id')::uuid;
  v_request := (p_payload ->> 'request_id')::uuid;
  v_cash    := (p_payload ->> 'cash_entry_id')::uuid;
  v_record  := coalesce(v_bill, v_request, v_cash);
  v_path    := p_payload ->> 'storage_path';
  v_size    := (p_payload ->> 'size_bytes')::integer;
  v_type    := p_payload ->> 'content_type';
  if num_nonnulls(v_bill, v_request, v_cash) <> 1 then
    raise exception 'a photo belongs to one bill, request or expense' using errcode = '22023';
  end if;

  select * into v_existing from public.money_photos where id = p_record_id;
  if not found then
    -- Under the caller's RLS: the entry's site and organisation are the photo's.
    if v_bill is not null then
      select e.site_id, e.org_id into v_site, v_org from public.party_entries e where e.id = v_bill;
    elsif v_request is not null then
      select r.site_id, r.org_id into v_site, v_org from public.payment_requests r where r.id = v_request;
    else
      select c.site_id, c.org_id into v_site, v_org from public.cash_entries c where c.id = v_cash;
    end if;
    if not found then
      -- A caller whose amounts are hidden cannot read their own bill or request.
      select m.site_id, m.org_id into v_site, v_org from public.my_money_record(v_record) m;
    end if;
    if not found then
      if public.is_own_money_record(v_record) then
        raise exception 'not permitted to add this photo' using errcode = '42501';
      end if;
      -- The phone sends a bill or request before its photos, so it is on its way.
      raise exception 'the bill or request has not arrived yet' using errcode = '23503';
    end if;

    insert into public.money_photos
      (id, org_id, site_id, bill_id, request_id, cash_entry_id, storage_path, size_bytes, content_type)
    values (p_record_id, v_org, v_site, v_bill, v_request, v_cash, v_path, v_size, v_type)
    on conflict (id) do nothing;
    if found then
      return ('accepted', null)::public.sync_result;
    end if;
    -- Lost a race with the same id.
    select * into v_existing from public.money_photos where id = p_record_id;
  end if;

  if (v_existing.uploaded_by, v_existing.bill_id, v_existing.request_id, v_existing.cash_entry_id,
      v_existing.storage_path,
      v_existing.size_bytes, v_existing.content_type)
     is distinct from (auth.uid(), v_bill, v_request, v_cash, v_path, v_size, v_type) then
    raise exception 'photo % already holds other content', p_record_id using errcode = '23505';
  end if;
  return ('accepted', null)::public.sync_result;
end;
$$;

-- ------------------------------------------------------------ spend by head
-- As 20261229110000, with an expense counted under its own head. Same columns.
create or replace view public.cash_book_heads
with (security_invoker = true) as
select e.org_id,
       e.site_id,
       e.source,
       coalesce(e.head, e.category) as head,
       sum(case when e.reverses_id is null then e.amount_paise else -e.amount_paise end)::bigint as paise
  from public.cash_entries e
 group by e.org_id, e.site_id, e.source, coalesce(e.head, e.category)
union all
select l.org_id,
       l.site_id,
       'site' as source,
       'advance' as head,
       sum(case when l.reverses_id is null then l.amount_paise else -l.amount_paise end)::bigint as paise
  from public.worker_advance_lines l
 group by l.org_id, l.site_id;

-- ------------------------------------------- a closed tenant's heads go too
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
  delete from public.org_modules where org_id = p_org_id;
  delete from public.expense_heads where org_id = p_org_id;
  delete from public.organizations where id = p_org_id;

  update public.tenant_closures set purged_at = now() where org_id = p_org_id;
  perform set_config('alarsio.tenant_retention_purge', '', true);
  return true;
end
$$;
