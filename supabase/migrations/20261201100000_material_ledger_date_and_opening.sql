-- Materials: two more checks in apply_material_transaction (ADR-017 follow-up).
--   1. occurred_on may not be older than 365 days (UTC today - 365). A typo such as
--      2016 would otherwise sit in the ledger for ever.
--   2. An opening balance must be the first entry of a material. An opening that
--      arrives after other movements is refused, not added on top of them.
-- Both raise 22023, which sync_push turns into rejected / invalid_input. A replay of a
-- record already stored is still answered first, so an old row never bounces on retry.
-- Only the body changes; the signature and its grants stay as they were.

create or replace function public.apply_material_transaction(
  p_id          uuid,
  p_material_id uuid,
  p_kind        text,
  p_quantity    numeric,
  p_occurred_on date,
  p_reason      text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid      uuid := auth.uid();
  -- Rounded to the column's scale first, so a replay compares like with like.
  v_quantity numeric(12,3) := p_quantity;
  v_reason   text := nullif(btrim(p_reason), '');
  v_today    date := (now() at time zone 'utc')::date;
  v_site_id  uuid;
  v_org_id   uuid;
  v_existing public.material_transactions%rowtype;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_id is null then
    raise exception 'a transaction id is required' using errcode = '22023';
  end if;

  select * into v_existing from public.material_transactions where id = p_id;
  if found and public.material_transaction_matches(v_existing, v_uid, p_material_id,
                                                   p_kind, v_quantity, p_occurred_on, v_reason) then
    return;
  end if;

  select m.site_id, m.org_id into v_site_id, v_org_id
    from public.materials m
   where m.id = p_material_id;
  if not found or not public.can_record_on_site(v_site_id) then
    raise exception 'not permitted to record on this material' using errcode = '42501';
  end if;

  if v_existing.id is not null then
    raise exception 'transaction % already exists with different content', p_id
      using errcode = '23505';
  end if;

  -- India is ahead of UTC, so the local "today" is at most UTC today + 1.
  if p_occurred_on is null or p_occurred_on > v_today + 1 then
    raise exception 'occurred_on is missing or in the future' using errcode = '22023';
  end if;
  if p_occurred_on < v_today - 365 then
    raise exception 'occurred_on is more than 365 days ago' using errcode = '22023';
  end if;

  if p_kind = 'opening'
     and exists (select 1 from public.material_transactions where material_id = p_material_id) then
    raise exception 'the opening balance must be the first entry of a material' using errcode = '22023';
  end if;

  insert into public.material_transactions
    (id, org_id, site_id, material_id, kind, quantity, reason, occurred_on, recorded_by)
  values
    (p_id, v_org_id, v_site_id, p_material_id, p_kind, v_quantity, v_reason, p_occurred_on, v_uid)
  on conflict (id) do nothing;

  if found then
    return;
  end if;

  -- Lost a race with the same id: a replay if it matches, a conflict if not.
  select * into v_existing from public.material_transactions where id = p_id;
  if not public.material_transaction_matches(v_existing, v_uid, p_material_id,
                                             p_kind, v_quantity, p_occurred_on, v_reason) then
    raise exception 'transaction % already exists with different content', p_id
      using errcode = '23505';
  end if;
end;
$$;
