-- Hide rates and amounts, part 2: cash, advances, bills and payment requests. ADR-085 M5, ADR-089,
-- issue #406. Owners: Site cash book and Worker advances (Nikhil); the check is Identity's.
--
-- One restrictive SELECT policy per money table. The existing policies are not changed. Views over
-- these tables are security_invoker, so they follow: cash_book_totals, cash_book_days,
-- party_balances, party_ledger_lines, payment_request_status, worker_advance_lines and
-- worker_advance_totals. parties holds names only and stays readable.
--
-- Writes go through definer functions, except payment requests and photos. Their handlers read the
-- rows as the caller, which a hidden caller can no longer do, so both are fixed here.

create policy worker_advances_hide_amounts on public.worker_advances
  as restrictive for select to authenticated
  using (public.can_see_amounts(org_id));

create policy cash_entries_hide_amounts on public.cash_entries
  as restrictive for select to authenticated
  using (public.can_see_amounts(org_id));

create policy party_entries_hide_amounts on public.party_entries
  as restrictive for select to authenticated
  using (public.can_see_amounts(org_id));

create policy payment_requests_hide_amounts on public.payment_requests
  as restrictive for select to authenticated
  using (public.can_see_amounts(org_id));

-- -------------------------------------------------------- payment requests
-- The caller's own request, whatever they may read now: for answering a retry.
create function public.my_payment_request(p_id uuid)
returns setof public.payment_requests
language sql
stable
security definer
set search_path = public
as $$
  select * from public.payment_requests r where r.id = p_id and r.requested_by = auth.uid()
$$;

revoke all on function public.my_payment_request(uuid) from public, anon;
grant execute on function public.my_payment_request(uuid) to authenticated;

-- Body of 20261224100000, with two changes: a replay is also found through my_payment_request(),
-- and the insert has no ON CONFLICT, which would ask the caller to be able to read the new row.
create or replace function public.sync_payment_requests(p_record_id uuid, p_payload jsonb)
returns public.sync_result
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_bad_field text;
  v_site      uuid;
  v_party     uuid;
  v_amount    bigint;
  v_note      text := nullif(btrim(p_payload ->> 'note'), '');
  v_org_id    uuid;
  v_existing  public.payment_requests;
begin
  select f.key into v_bad_field
    from (values ('site_id',      array['string']),
                 ('party_id',     array['string']),
                 ('amount_paise', array['number']),
                 ('note',         array['string', 'null'])) as f (key, types)
   where coalesce(jsonb_typeof(p_payload -> f.key), 'null') <> all (f.types)
   limit 1;
  if v_bad_field is not null then
    raise exception 'payload field % is missing or has the wrong type', v_bad_field
      using errcode = '22023';
  end if;

  v_site   := (p_payload ->> 'site_id')::uuid;
  v_party  := (p_payload ->> 'party_id')::uuid;
  v_amount := (p_payload ->> 'amount_paise')::bigint;

  -- A replay of the same request is accepted, whatever has happened to it since.
  select * into v_existing from public.payment_requests where id = p_record_id;
  if not found then
    select * into v_existing from public.my_payment_request(p_record_id);
  end if;
  if v_existing.id is null then
    -- Under the caller's RLS, so a site they cannot see is the same refusal as no site.
    select d.org_id into v_org_id from public.site_directory d where d.id = v_site;
    if not found then
      raise exception 'not permitted to request a payment at this site' using errcode = '42501';
    end if;

    begin
      insert into public.payment_requests (id, org_id, site_id, party_id, amount_paise, note, requested_by)
      values (p_record_id, v_org_id, v_site, v_party, v_amount, v_note, auth.uid());
      return ('accepted', null)::public.sync_result;
    exception when unique_violation then
      -- Lost a race with the same id, or the id is someone else's.
      select * into v_existing from public.my_payment_request(p_record_id);
    end;
  end if;

  if (v_existing.requested_by, v_existing.site_id, v_existing.party_id, v_existing.amount_paise, v_existing.note)
     is distinct from (auth.uid(), v_site, v_party, v_amount, v_note) then
    raise exception 'request % already holds other content', p_record_id using errcode = '23505';
  end if;
  return ('accepted', null)::public.sync_result;
end;
$$;

-- ------------------------------------------------------------------ photos
-- The caller's own bill or payment request that they can still reach: its organisation and site.
-- The reach test is the one of party_entries_select and payment_requests_select, without the hide.
create function public.my_money_record(p_id uuid)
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
           where r.id = p_id and r.requested_by = auth.uid()) m
   where (public.can_view_wages(m.org_id) and public.has_site_access(m.site_id))
      or public.can_record_on_site(m.site_id)
$$;

revoke all on function public.my_money_record(uuid) from public, anon;
grant execute on function public.my_money_record(uuid) to authenticated;

-- Same rule as before (your own bill or request, at a site you can reach), now true for a hidden
-- caller too.
drop policy money_photos_insert on public.money_photos;
create policy money_photos_insert on public.money_photos
  for insert to authenticated
  with check (
    uploaded_by = auth.uid()
    and exists (select 1 from public.my_money_record(coalesce(money_photos.bill_id, money_photos.request_id)))
  );

-- A hidden user keeps sight of the photos they took themselves: the upload and its retry need the
-- row, and a photo of another person's bill stays hidden with the bill.
drop policy money_photos_select on public.money_photos;
create policy money_photos_select on public.money_photos
  for select to authenticated
  using (
    exists (select 1 from public.party_entries e where e.id = money_photos.bill_id)
    or exists (select 1 from public.payment_requests r where r.id = money_photos.request_id)
    or (uploaded_by = auth.uid() and not public.can_see_amounts(org_id))
  );

-- Body of 20261224120000, plus the my_money_record() lookup.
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
  v_path    := p_payload ->> 'storage_path';
  v_size    := (p_payload ->> 'size_bytes')::integer;
  v_type    := p_payload ->> 'content_type';
  if num_nonnulls(v_bill, v_request) <> 1 then
    raise exception 'a photo belongs to one bill or one request' using errcode = '22023';
  end if;

  select * into v_existing from public.money_photos where id = p_record_id;
  if not found then
    -- Under the caller's RLS: the entry's site and organisation are the photo's.
    if v_bill is not null then
      select e.site_id, e.org_id into v_site, v_org from public.party_entries e where e.id = v_bill;
    else
      select r.site_id, r.org_id into v_site, v_org from public.payment_requests r where r.id = v_request;
    end if;
    if not found then
      -- A caller whose amounts are hidden cannot read their own bill or request.
      select m.site_id, m.org_id into v_site, v_org from public.my_money_record(coalesce(v_bill, v_request)) m;
    end if;
    if not found then
      if public.is_own_money_record(coalesce(v_bill, v_request)) then
        raise exception 'not permitted to add this photo' using errcode = '42501';
      end if;
      -- The phone sends a bill or request before its photos, so it is on its way.
      raise exception 'the bill or request has not arrived yet' using errcode = '23503';
    end if;

    insert into public.money_photos
      (id, org_id, site_id, bill_id, request_id, storage_path, size_bytes, content_type)
    values (p_record_id, v_org, v_site, v_bill, v_request, v_path, v_size, v_type)
    on conflict (id) do nothing;
    if found then
      return ('accepted', null)::public.sync_result;
    end if;
    -- Lost a race with the same id.
    select * into v_existing from public.money_photos where id = p_record_id;
  end if;

  if (v_existing.uploaded_by, v_existing.bill_id, v_existing.request_id, v_existing.storage_path,
      v_existing.size_bytes, v_existing.content_type)
     is distinct from (auth.uid(), v_bill, v_request, v_path, v_size, v_type) then
    raise exception 'photo % already holds other content', p_record_id using errcode = '23505';
  end if;
  return ('accepted', null)::public.sync_result;
end;
$$;
