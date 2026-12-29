-- Vehicles and fuel. An add-on (ADR-092, key 'vehicles'). Issue #480. Owner: Manish.
--
--   vehicles         one vehicle or machine at a site: own or rented. Never edited
--   vehicle_rates    a rented one's rate, apart so hidden amounts keep the vehicle readable
--   vehicle_days     append-only: days or hours worked, meter reading. A mistake is a reversal row
--   fuel_movements   append-only: litres bought from a party, or issued to a vehicle
--
-- Money is not stored here. A rented vehicle's day and a fuel purchase are party bills with the
-- same id, written through the cash book's apply_party_bill, so the bill photo is a money photo.
--
-- Writers: apply_vehicle, apply_vehicle_day, apply_fuel_movement, sync_vehicle_days and
-- sync_fuel_movements. Published reads: vehicle_summary, vehicle_day_lines, fuel_lines, fuel_stock.
--
-- Every write path asks module_enabled; reads do not. sync_push, minimize_audit_snapshot and
-- purge_closed_tenant are 20270105090000, each with only the new names added.

-- ------------------------------------------------------------------- tables
create table public.vehicles (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null,
  site_id    uuid not null,
  name       text not null check (name = btrim(name) and char_length(name) between 1 and 60),
  number     text check (number is null or (number = btrim(number) and char_length(number) between 1 and 20)),
  ownership  text not null check (ownership in ('own', 'rented')),
  -- What one vehicle day counts.
  rate_unit  text not null check (rate_unit in ('day', 'hour')),
  -- What its meter shows: km gives km per litre, hours give litres per hour.
  meter      text not null check (meter in ('km', 'hour')),
  -- The owner of a rented one.
  party_id   uuid,
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),

  constraint vehicles_site_fk foreign key (site_id, org_id) references public.sites (id, org_id),
  constraint vehicles_party_fk foreign key (party_id, org_id) references public.parties (id, org_id),
  constraint vehicles_owner check ((ownership = 'rented') = (party_id is not null)),
  constraint vehicles_place_key unique (id, site_id, org_id)
);
create unique index vehicles_site_name_idx on public.vehicles (site_id, lower(name));
create index vehicles_party_idx on public.vehicles (party_id);

create table public.vehicle_rates (
  -- The vehicle's own id.
  id         uuid primary key,
  org_id     uuid not null,
  site_id    uuid not null,
  -- Whole paise for one day or hour. 24 hours stays inside a party bill's limit.
  rate_paise bigint not null check (rate_paise > 0 and rate_paise <= 40000000),
  created_at timestamptz not null default now(),
  constraint vehicle_rates_vehicle_fk foreign key (id, site_id, org_id)
    references public.vehicles (id, site_id, org_id)
);

create table public.vehicle_days (
  -- Made on the phone, so a replayed push lands on the same row.
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null,
  site_id       uuid not null,
  vehicle_id    uuid not null,
  work_date     date not null,
  -- Days or hours, by the vehicle's rate_unit.
  quantity      numeric(6, 2) not null check (quantity > 0 and quantity <= 24),
  meter_reading numeric(12, 1) check (meter_reading is null or meter_reading >= 0),
  note          text check (note is null or (note = btrim(note) and char_length(note) between 1 and 300)),
  -- Null for a day worked; the row it cancels for a reversal.
  reverses_id   uuid,
  recorded_by   uuid not null references auth.users (id),
  created_at    timestamptz not null default now(),

  constraint vehicle_days_vehicle_fk foreign key (vehicle_id, site_id, org_id)
    references public.vehicles (id, site_id, org_id),
  constraint vehicle_days_row_key unique (id, vehicle_id, work_date, quantity),
  constraint vehicle_days_reverses_fk foreign key (reverses_id, vehicle_id, work_date, quantity)
    references public.vehicle_days (id, vehicle_id, work_date, quantity),
  constraint vehicle_days_reverses_once unique (reverses_id)
);
create index vehicle_days_vehicle_idx on public.vehicle_days (vehicle_id, work_date);
create index vehicle_days_site_idx on public.vehicle_days (site_id, work_date);

create table public.fuel_movements (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null,
  site_id     uuid not null,
  kind        text not null check (kind in ('purchase', 'issue')),
  entry_date  date not null,
  litres      numeric(10, 2) not null check (litres > 0 and litres <= 100000),
  vehicle_id  uuid,
  party_id    uuid,
  note        text check (note is null or (note = btrim(note) and char_length(note) between 1 and 200)),
  reverses_id uuid,
  recorded_by uuid not null references auth.users (id),
  created_at  timestamptz not null default now(),

  constraint fuel_movements_site_fk foreign key (site_id, org_id) references public.sites (id, org_id),
  constraint fuel_movements_vehicle_fk foreign key (vehicle_id, site_id, org_id)
    references public.vehicles (id, site_id, org_id),
  constraint fuel_movements_party_fk foreign key (party_id, org_id) references public.parties (id, org_id),
  constraint fuel_movements_shape check (
    (kind = 'purchase' and party_id is not null and vehicle_id is null)
    or (kind = 'issue' and vehicle_id is not null and party_id is null)
  ),
  constraint fuel_movements_row_key unique (id, site_id, kind, entry_date, litres),
  constraint fuel_movements_reverses_fk foreign key (reverses_id, site_id, kind, entry_date, litres)
    references public.fuel_movements (id, site_id, kind, entry_date, litres),
  constraint fuel_movements_reverses_once unique (reverses_id)
);
create index fuel_movements_site_idx on public.fuel_movements (site_id, entry_date);
create index fuel_movements_vehicle_idx on public.fuel_movements (vehicle_id);

-- -------------------------------------------------------------- append-only
-- Refused even for the table owner. Only the tenant purge may delete.
create function public.block_vehicle_mutation()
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
revoke all on function public.block_vehicle_mutation() from public, anon, authenticated;

create trigger vehicles_block_mutation before update or delete on public.vehicles
  for each row execute function public.block_vehicle_mutation();
create trigger vehicles_block_truncate before truncate on public.vehicles
  for each statement execute function public.block_vehicle_mutation();
create trigger vehicle_rates_block_mutation before update or delete on public.vehicle_rates
  for each row execute function public.block_vehicle_mutation();
create trigger vehicle_rates_block_truncate before truncate on public.vehicle_rates
  for each statement execute function public.block_vehicle_mutation();
create trigger vehicle_days_block_mutation before update or delete on public.vehicle_days
  for each row execute function public.block_vehicle_mutation();
create trigger vehicle_days_block_truncate before truncate on public.vehicle_days
  for each statement execute function public.block_vehicle_mutation();
create trigger fuel_movements_block_mutation before update or delete on public.fuel_movements
  for each row execute function public.block_vehicle_mutation();
create trigger fuel_movements_block_truncate before truncate on public.fuel_movements
  for each statement execute function public.block_vehicle_mutation();

-- ---------------------------------------------------------------------- RLS
alter table public.vehicles enable row level security;
alter table public.vehicle_rates enable row level security;
alter table public.vehicle_days enable row level security;
alter table public.fuel_movements enable row level security;

revoke all on public.vehicles, public.vehicle_rates, public.vehicle_days, public.fuel_movements
  from public, anon, authenticated;
grant select on public.vehicles, public.vehicle_rates, public.vehicle_days, public.fuel_movements to authenticated;

create policy vehicles_select on public.vehicles
  for select to authenticated using (public.has_site_access(site_id));
create policy vehicle_days_select on public.vehicle_days
  for select to authenticated using (public.has_site_access(site_id));
create policy fuel_movements_select on public.fuel_movements
  for select to authenticated using (public.has_site_access(site_id));
-- The rate: whoever set the vehicle up, or reads the site's money.
create policy vehicle_rates_select on public.vehicle_rates
  for select to authenticated
  using (public.can_review_site(site_id) or (public.can_view_wages(org_id) and public.has_site_access(site_id)));
create policy vehicle_rates_hide_amounts on public.vehicle_rates
  as restrictive for select to authenticated using (public.can_see_amounts(org_id));

create trigger vehicles_audit after insert or update or delete on public.vehicles
  for each row execute function public.write_audit();
create trigger vehicle_rates_audit after insert or update or delete on public.vehicle_rates
  for each row execute function public.write_audit();
create trigger vehicle_days_audit after insert or update or delete on public.vehicle_days
  for each row execute function public.write_audit();
create trigger fuel_movements_audit after insert or update or delete on public.fuel_movements
  for each row execute function public.write_audit();

-- ---------------------------------------------------------- published reads
create view public.vehicle_day_lines with (security_invoker = true) as
select d.id, d.org_id, d.site_id, d.vehicle_id, v.name, v.rate_unit, d.work_date, d.quantity, d.meter_reading,
       d.note, d.reverses_id, d.recorded_by, d.created_at,
       exists (select 1 from public.vehicle_days x where x.reverses_id = d.id) as cancelled,
       round(d.quantity * r.rate_paise)::bigint as amount_paise
  from public.vehicle_days d
  join public.vehicles v on v.id = d.vehicle_id
  left join public.vehicle_rates r on r.id = v.id;

-- amount_paise is the party bill's, so only a caller who reads the bill sees it.
create view public.fuel_lines with (security_invoker = true) as
select m.id, m.org_id, m.site_id, m.kind, m.entry_date, m.litres, m.vehicle_id, v.name as vehicle_name,
       m.party_id, p.name as party_name, m.note, m.reverses_id, m.recorded_by, m.created_at,
       exists (select 1 from public.fuel_movements x where x.reverses_id = m.id) as cancelled,
       b.amount_paise
  from public.fuel_movements m
  left join public.vehicles v on v.id = m.vehicle_id
  left join public.parties p on p.id = m.party_id
  left join public.party_entries b on b.id = m.id;

create view public.fuel_stock with (security_invoker = true) as
with totals as (
  select m.org_id, m.site_id,
         sum(case when m.kind = 'purchase'
                  then (case when m.reverses_id is null then m.litres else -m.litres end) else 0 end) as in_litres,
         sum(case when m.kind = 'issue'
                  then (case when m.reverses_id is null then m.litres else -m.litres end) else 0 end) as out_litres
    from public.fuel_movements m
   group by m.org_id, m.site_id
)
select t.org_id, t.site_id, t.in_litres, t.out_litres, t.in_litres - t.out_litres as stock_litres
  from totals t;

-- Mileage is between the first and the last meter reading: km per litre, or litres per hour for a
-- machine, over the fuel issued after the first reading's day up to the last one's.
-- rate_paise and cost_paise are null for a caller who may not read the rate, and for an own vehicle.
create view public.vehicle_summary with (security_invoker = true) as
select v.id, v.org_id, v.site_id, v.name, v.number, v.ownership, v.rate_unit, v.meter, v.party_id,
       p.name as party_name, r.rate_paise, d.worked, d.cost_paise, f.litres,
       m.meter_first, m.meter_last,
       case
         when m.meter_last > m.meter_first and u.litres > 0 then
           round(case v.meter when 'km' then (m.meter_last - m.meter_first) / u.litres
                              else u.litres / (m.meter_last - m.meter_first) end, 2)
       end as mileage
  from public.vehicles v
  left join public.parties p on p.id = v.party_id
  left join public.vehicle_rates r on r.id = v.id
  cross join lateral (
    select coalesce(sum(case when e.reverses_id is null then e.quantity else -e.quantity end), 0) as worked,
           case when r.rate_paise is not null then
             coalesce(sum(case when e.reverses_id is null then 1 else -1 end * round(e.quantity * r.rate_paise)), 0)::bigint
           end as cost_paise
      from public.vehicle_days e
     where e.vehicle_id = v.id
  ) d
  cross join lateral (
    select coalesce(sum(case when i.reverses_id is null then i.litres else -i.litres end), 0) as litres
      from public.fuel_movements i
     where i.vehicle_id = v.id
  ) f
  cross join lateral (
    select min(e.meter_reading) as meter_first, max(e.meter_reading) as meter_last,
           min(e.work_date) as first_on, max(e.work_date) as last_on
      from public.vehicle_days e
     where e.vehicle_id = v.id and e.meter_reading is not null and e.reverses_id is null
       and not exists (select 1 from public.vehicle_days x where x.reverses_id = e.id)
  ) m
  cross join lateral (
    select coalesce(sum(case when i.reverses_id is null then i.litres else -i.litres end), 0) as litres
      from public.fuel_movements i
     where i.vehicle_id = v.id and i.entry_date > m.first_on and i.entry_date <= m.last_on
  ) u;

revoke all on public.vehicle_day_lines, public.fuel_lines, public.fuel_stock, public.vehicle_summary
  from public, anon, authenticated;
grant select on public.vehicle_day_lines, public.fuel_lines, public.fuel_stock, public.vehicle_summary
  to authenticated;

-- ------------------------------------------------------------- apply_vehicle
create function public.apply_vehicle(
  p_id         uuid,
  p_site_id    uuid,
  p_name       text,
  p_number     text,
  p_ownership  text,
  p_rate_unit  text,
  p_meter      text,
  p_party_id   uuid default null,
  p_rate_paise bigint default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid    uuid := auth.uid();
  v_name   text := nullif(btrim(p_name), '');
  v_number text := nullif(btrim(p_number), '');
  v_org_id uuid;
  v_status text;
  v_old    public.vehicles%rowtype;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  select d.org_id, d.status into v_org_id, v_status from public.site_directory d where d.id = p_site_id;
  if v_org_id is null or not public.can_review_site(p_site_id) then
    raise exception 'not permitted to add a vehicle at this site' using errcode = '42501';
  end if;
  if p_id is null or v_name is null or p_ownership is null or p_rate_unit is null or p_meter is null then
    raise exception 'an id, name, ownership, rate unit and meter are required' using errcode = '22023';
  end if;
  if (p_ownership = 'rented') <> (p_party_id is not null) or (p_ownership = 'rented') <> (p_rate_paise is not null) then
    raise exception 'a rented vehicle needs its owner and rate, an own one has neither' using errcode = '22023';
  end if;

  select * into v_old from public.vehicles where id = p_id;
  if found then
    if v_old.created_by = v_uid and v_old.site_id = p_site_id and v_old.name = v_name
       and v_old.number is not distinct from v_number and v_old.ownership = p_ownership
       and v_old.rate_unit = p_rate_unit and v_old.meter = p_meter and v_old.party_id is not distinct from p_party_id
       and (select r.rate_paise from public.vehicle_rates r where r.id = p_id) is not distinct from p_rate_paise then
      return;
    end if;
    raise exception 'vehicle % already exists with different content', p_id using errcode = '23505';
  end if;

  if not public.module_enabled(v_org_id, 'vehicles') then
    raise exception 'vehicles are switched off' using errcode = 'PS411';
  end if;
  if v_status = 'archived' then
    raise exception 'site % is archived', p_site_id using errcode = '55000';
  end if;
  -- A party of another organisation fails vehicles_party_fk.
  insert into public.vehicles (id, org_id, site_id, name, number, ownership, rate_unit, meter, party_id, created_by)
  values (p_id, v_org_id, p_site_id, v_name, v_number, p_ownership, p_rate_unit, p_meter, p_party_id, v_uid);
  if p_rate_paise is not null then
    insert into public.vehicle_rates (id, org_id, site_id, rate_paise)
    values (p_id, v_org_id, p_site_id, p_rate_paise);
  end if;
end;
$$;
revoke all on function public.apply_vehicle(uuid, uuid, text, text, text, text, text, uuid, bigint) from public, anon;
grant execute on function public.apply_vehicle(uuid, uuid, text, text, text, text, text, uuid, bigint) to authenticated;

-- --------------------------------------------------------- apply_vehicle_day
-- A rented vehicle's day is also what its owner is owed: a party bill with the same id.
create function public.apply_vehicle_day(
  p_id          uuid,
  p_vehicle_id  uuid,
  p_work_date   date,
  p_quantity    numeric,
  p_meter       numeric default null,
  p_note        text default null,
  p_reverses_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid     uuid := auth.uid();
  v_note    text := nullif(btrim(p_note), '');
  v_vehicle public.vehicles%rowtype;
  v_old     public.vehicle_days%rowtype;
  v_target  public.vehicle_days%rowtype;
  v_status  text;
  v_rate    bigint;
  v_day     numeric;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_id is null or p_quantity is null or p_quantity <> round(p_quantity, 2)
     or p_meter <> round(p_meter, 1) then
    raise exception 'an id and a quantity with at most 2 decimals are required' using errcode = '22023';
  end if;

  -- A replay of the caller's own record is answered before any permission check.
  select * into v_old from public.vehicle_days where id = p_id;
  if found and v_old.recorded_by = v_uid and v_old.vehicle_id = p_vehicle_id and v_old.work_date = p_work_date
     and v_old.quantity = p_quantity and v_old.meter_reading is not distinct from p_meter
     and v_old.note is not distinct from v_note and v_old.reverses_id is not distinct from p_reverses_id then
    return;
  end if;

  -- Who may bill a party may record a day; a manager may also cancel one.
  select * into v_vehicle from public.vehicles where id = p_vehicle_id;
  if not found
     or not (public.can_record_on_site(v_vehicle.site_id)
             or (public.can_view_wages(v_vehicle.org_id) and public.has_site_access(v_vehicle.site_id))
             or (p_reverses_id is not null and public.can_review_site(v_vehicle.site_id))) then
    raise exception 'not permitted to record this vehicle' using errcode = '42501';
  end if;
  if v_old.id is not null then
    raise exception 'vehicle day % already exists with different content', p_id using errcode = '23505';
  end if;
  if not public.module_enabled(v_vehicle.org_id, 'vehicles') then
    raise exception 'vehicles are switched off' using errcode = 'PS411';
  end if;

  select d.status into v_status from public.site_directory d where d.id = v_vehicle.site_id;
  if v_status = 'archived' then
    raise exception 'site % is archived', v_vehicle.site_id using errcode = '55000';
  end if;
  -- India is ahead of UTC, so the local "today" is at most UTC today + 1.
  if p_work_date is null or p_work_date > (now() at time zone 'utc')::date + 1 then
    raise exception 'work_date is missing or in the future' using errcode = '22023';
  end if;
  perform public.check_backdate_limit(v_vehicle.site_id, p_work_date);

  if p_reverses_id is not null then
    select * into v_target from public.vehicle_days where id = p_reverses_id;
    if not found or v_target.vehicle_id <> v_vehicle.id or v_target.reverses_id is not null
       or v_target.work_date <> p_work_date or v_target.quantity <> p_quantity then
      raise exception 'vehicle day % cannot be reversed this way', p_reverses_id using errcode = '23514';
    end if;
  else
    -- Two people marking the same day must not bill it twice.
    perform pg_advisory_xact_lock(hashtextextended(v_vehicle.id::text, 0));
    select coalesce(sum(case when d.reverses_id is null then d.quantity else -d.quantity end), 0) into v_day
      from public.vehicle_days d
     where d.vehicle_id = v_vehicle.id and d.work_date = p_work_date;
    if v_day + p_quantity > (case v_vehicle.rate_unit when 'day' then 1 else 24 end) then
      raise exception 'this vehicle is already marked for %', p_work_date using errcode = '23514';
    end if;
  end if;

  insert into public.vehicle_days
    (id, org_id, site_id, vehicle_id, work_date, quantity, meter_reading, note, reverses_id, recorded_by)
  values
    (p_id, v_vehicle.org_id, v_vehicle.site_id, v_vehicle.id, p_work_date, p_quantity, p_meter, v_note,
     p_reverses_id, v_uid);

  if v_vehicle.ownership = 'rented' then
    select r.rate_paise into v_rate from public.vehicle_rates r where r.id = v_vehicle.id;
    -- A bill already in the party ledger is never claimed afterwards.
    if exists (select 1 from public.party_entries where id = p_id) then
      raise exception 'party entry % already exists', p_id using errcode = '23505';
    end if;
    -- The office may have cancelled the bill in the party ledger already.
    if p_reverses_id is null
       or not exists (select 1 from public.party_entries where reverses_id = p_reverses_id) then
      perform public.apply_party_bill(p_id, v_vehicle.site_id, v_vehicle.party_id, p_work_date,
        round(p_quantity * v_rate)::bigint, case when p_reverses_id is null then v_vehicle.name end, p_reverses_id);
    end if;
  end if;
end;
$$;
revoke all on function public.apply_vehicle_day(uuid, uuid, date, numeric, numeric, text, uuid) from public, anon;
grant execute on function public.apply_vehicle_day(uuid, uuid, date, numeric, numeric, text, uuid) to authenticated;

-- ------------------------------------------------------- apply_fuel_movement
-- A purchase is also what the supplier is owed: a party bill with the same id. More litres issued
-- than the stock holds is accepted: it happened. The reads show it.
create function public.apply_fuel_movement(
  p_id           uuid,
  p_site_id      uuid,
  p_kind         text,
  p_entry_date   date,
  p_litres       numeric,
  p_vehicle_id   uuid default null,
  p_party_id     uuid default null,
  p_amount_paise bigint default null,
  p_note         text default null,
  p_reverses_id  uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid    uuid := auth.uid();
  v_note   text := nullif(btrim(p_note), '');
  v_org_id uuid;
  v_status text;
  v_old    public.fuel_movements%rowtype;
  v_target public.fuel_movements%rowtype;
  v_bill   bigint;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_id is null or p_kind is null or p_litres is null or p_litres <> round(p_litres, 2) then
    raise exception 'an id, kind and litres with at most 2 decimals are required' using errcode = '22023';
  end if;

  -- A replay of the caller's own record is answered before any permission check.
  select * into v_old from public.fuel_movements where id = p_id;
  if found and v_old.recorded_by = v_uid and v_old.site_id = p_site_id and v_old.kind = p_kind
     and v_old.entry_date = p_entry_date and v_old.litres = p_litres
     and v_old.vehicle_id is not distinct from p_vehicle_id and v_old.party_id is not distinct from p_party_id
     and v_old.note is not distinct from v_note and v_old.reverses_id is not distinct from p_reverses_id
     and (p_amount_paise is null
          or exists (select 1 from public.party_entries b where b.id = p_id and b.amount_paise = p_amount_paise)) then
    return;
  end if;

  select d.org_id, d.status into v_org_id, v_status from public.site_directory d where d.id = p_site_id;
  if v_org_id is null
     or not (public.can_record_on_site(p_site_id)
             or (public.can_view_wages(v_org_id) and public.has_site_access(p_site_id))
             or (p_reverses_id is not null and public.can_review_site(p_site_id))) then
    raise exception 'not permitted to record fuel at this site' using errcode = '42501';
  end if;
  if v_old.id is not null then
    raise exception 'fuel movement % already exists with different content', p_id using errcode = '23505';
  end if;
  if not public.module_enabled(v_org_id, 'vehicles') then
    raise exception 'vehicles are switched off' using errcode = 'PS411';
  end if;
  if v_status = 'archived' then
    raise exception 'site % is archived', p_site_id using errcode = '55000';
  end if;
  if p_entry_date is null or p_entry_date > (now() at time zone 'utc')::date + 1 then
    raise exception 'entry_date is missing or in the future' using errcode = '22023';
  end if;
  perform public.check_backdate_limit(p_site_id, p_entry_date);

  if p_reverses_id is not null then
    select * into v_target from public.fuel_movements where id = p_reverses_id;
    if not found or v_target.site_id <> p_site_id or v_target.kind <> p_kind or v_target.reverses_id is not null
       or v_target.entry_date <> p_entry_date or v_target.litres <> p_litres
       or v_target.vehicle_id is distinct from p_vehicle_id or v_target.party_id is distinct from p_party_id then
      raise exception 'fuel movement % cannot be reversed this way', p_reverses_id using errcode = '23514';
    end if;
  elsif p_kind = 'purchase' and p_amount_paise is null then
    raise exception 'a purchase needs an amount' using errcode = '22023';
  end if;

  -- An issue to a vehicle of another site fails fuel_movements_vehicle_fk.
  insert into public.fuel_movements
    (id, org_id, site_id, kind, entry_date, litres, vehicle_id, party_id, note, reverses_id, recorded_by)
  values
    (p_id, v_org_id, p_site_id, p_kind, p_entry_date, p_litres, p_vehicle_id, p_party_id, v_note,
     p_reverses_id, v_uid);

  if p_kind = 'purchase' then
    if exists (select 1 from public.party_entries where id = p_id) then
      raise exception 'party entry % already exists', p_id using errcode = '23505';
    end if;
    if p_reverses_id is null then
      perform public.apply_party_bill(p_id, p_site_id, p_party_id, p_entry_date, p_amount_paise,
        coalesce(v_note, 'Fuel'));
    elsif not exists (select 1 from public.party_entries where reverses_id = p_reverses_id) then
      select b.amount_paise into v_bill from public.party_entries b where b.id = p_reverses_id;
      perform public.apply_party_bill(p_id, p_site_id, p_party_id, p_entry_date, v_bill, null, p_reverses_id);
    end if;
  end if;
end;
$$;
revoke all on function public.apply_fuel_movement(uuid, uuid, text, date, numeric, uuid, uuid, bigint, text, uuid)
  from public, anon;
grant execute on function public.apply_fuel_movement(uuid, uuid, text, date, numeric, uuid, uuid, bigint, text, uuid)
  to authenticated;

-- ------------------------------------------------------------ sync handlers
-- vehicle_days payload: site_id, vehicle_id, work_date, quantity, meter, note. A phone only adds.
create function public.sync_vehicle_days(p_record_id uuid, p_payload jsonb)
returns public.sync_result
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_bad_field text;
begin
  select f.key into v_bad_field
    from (values ('vehicle_id', array['string']),
                 ('work_date',  array['string']),
                 ('quantity',   array['number']),
                 ('meter',      array['number', 'null']),
                 ('note',       array['string', 'null'])) as f (key, types)
   where coalesce(jsonb_typeof(p_payload -> f.key), 'null') <> all (f.types)
   limit 1;
  if v_bad_field is not null then
    raise exception 'payload field % is missing or has the wrong type', v_bad_field using errcode = '22023';
  end if;

  perform public.apply_vehicle_day(
    p_record_id, (p_payload ->> 'vehicle_id')::uuid, (p_payload ->> 'work_date')::date,
    (p_payload ->> 'quantity')::numeric, (p_payload ->> 'meter')::numeric, p_payload ->> 'note');
  return ('accepted', null)::public.sync_result;
end;
$$;
revoke all on function public.sync_vehicle_days(uuid, jsonb) from public, anon;
grant execute on function public.sync_vehicle_days(uuid, jsonb) to authenticated;

-- fuel_movements payload: site_id, kind, entry_date, litres, vehicle_id, party_id, amount_paise, note.
create function public.sync_fuel_movements(p_record_id uuid, p_payload jsonb)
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
                 ('kind',         array['string']),
                 ('entry_date',   array['string']),
                 ('litres',       array['number']),
                 ('vehicle_id',   array['string', 'null']),
                 ('party_id',     array['string', 'null']),
                 ('amount_paise', array['number', 'null']),
                 ('note',         array['string', 'null'])) as f (key, types)
   where coalesce(jsonb_typeof(p_payload -> f.key), 'null') <> all (f.types)
   limit 1;
  if v_bad_field is not null then
    raise exception 'payload field % is missing or has the wrong type', v_bad_field using errcode = '22023';
  end if;

  perform public.apply_fuel_movement(
    p_record_id, (p_payload ->> 'site_id')::uuid, p_payload ->> 'kind', (p_payload ->> 'entry_date')::date,
    (p_payload ->> 'litres')::numeric, (p_payload ->> 'vehicle_id')::uuid, (p_payload ->> 'party_id')::uuid,
    (p_payload ->> 'amount_paise')::bigint, p_payload ->> 'note');
  return ('accepted', null)::public.sync_result;
end;
$$;
revoke all on function public.sync_fuel_movements(uuid, jsonb) from public, anon;
grant execute on function public.sync_fuel_movements(uuid, jsonb) to authenticated;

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
    'work_entries', 'work_entry_photos',
    'vehicle_days', 'fuel_movements'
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
      'geofence_radius_m', 'rate_paise', 'litres', 'meter_reading', 'latitude', 'longitude', 'check_in_lat', 'check_in_lng', 'check_out_lat', 'check_out_lng'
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
        'item_id', 'issue_id', 'subcontractor_id', 'work_order_id', 'entry_id', 'vehicle_id')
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
        'add', 'issue', 'return', 'adjust', 'purchase'))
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

-- -------------------------------------------- a closed tenant's vehicles go too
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
