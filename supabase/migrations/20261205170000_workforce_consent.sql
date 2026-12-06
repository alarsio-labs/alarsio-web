-- Workforce, ADR-071. The caller attests consent and the database stamps the evidence.
begin;

alter table public.workers
  add column consent_attested boolean not null default false,
  add column consent_recorded_at timestamptz,
  add column consent_recorded_by uuid,
  add constraint workers_consent_pair check ((consent_recorded_at is null) = (consent_recorded_by is null)),
  add constraint workers_consent_input_only check (not consent_attested);

grant insert (consent_attested), update (consent_attested) on public.workers to authenticated;

create function public.workers_record_consent()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  v_uid uuid := auth.uid();
  v_requires_consent boolean;
begin
  if tg_op = 'INSERT' then
    v_requires_consent := true;
  else
    v_requires_consent := new.phone is distinct from old.phone or new.full_name is distinct from old.full_name;
    -- Withdrawal removes the live contact data through anonymize_worker().
    if new.anonymized_at is not null and old.anonymized_at is null then
      new.consent_recorded_at := null;
      new.consent_recorded_by := null;
      return new;
    end if;
  end if;

  if v_uid is not null and v_requires_consent and new.consent_attested is not true then
    raise exception 'worker consent attestation required' using errcode = 'PT428';
  end if;
  if new.consent_attested and v_uid is not null then
    new.consent_recorded_at := now();
    new.consent_recorded_by := v_uid;
  end if;
  new.consent_attested := false;
  return new;
end
$$;

revoke all on function public.workers_record_consent() from public, anon, authenticated;
create trigger workers_record_consent
  before insert or update on public.workers
  for each row execute function public.workers_record_consent();

create or replace function public.import_workers(p_org_id uuid, p_rows jsonb)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_max constant int := 1000;
  v_row jsonb;
  v_i   int := 0;
  v_out jsonb := '[]'::jsonb;
  v_created boolean;
  v_n       int;
  v_code text;
  v_phone text;
  v_attested boolean;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if not public.can_manage_sites(p_org_id) then
    raise exception 'not permitted to import workers' using errcode = '42501';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'rows must be a json array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_rows) > v_max then
    raise exception 'at most % rows per import', v_max using errcode = '22023';
  end if;

  for v_row in select * from jsonb_array_elements(p_rows) loop
    v_i := v_i + 1;
    v_code := btrim(v_row ->> 'code');
    v_created := null;
    begin
      if jsonb_typeof(v_row) <> 'object' then
        raise exception 'row is not an object' using errcode = '22023';
      end if;

      v_phone := nullif(btrim(v_row ->> 'phone'), '');
      -- A new worker needs a phone. A row with no code key is always new. (A blank code
      -- is left to the table check below.)
      if v_phone is null
         and (v_code is null
              or (v_code <> '' and not exists (select 1 from public.workers w
                                                where w.org_id = p_org_id and lower(w.code) = lower(v_code)))) then
        v_out := v_out || jsonb_build_object('row', v_i, 'code', v_code, 'result', 'rejected', 'reason', 'phone_required');
        continue;
      end if;

      v_attested := v_row -> 'consent_attested' = 'true'::jsonb;
      if v_attested is not true then
        v_out := v_out || jsonb_build_object('row', v_i, 'code', v_code, 'result', 'rejected', 'reason', 'consent_required');
        continue;
      end if;

      insert into public.workers (org_id, code, full_name, phone, trade, pay_type, consent_attested)
      values (
        p_org_id,
        v_code,
        btrim(v_row ->> 'full_name'),
        v_phone,
        btrim(v_row ->> 'trade'),
        lower(btrim(v_row ->> 'pay_type')),
        v_attested
      )
      on conflict (org_id, (lower(code))) do update
        set full_name = excluded.full_name,
            -- W12: a blank phone in the file keeps the stored one.
            phone     = coalesce(excluded.phone, workers.phone),
            trade     = excluded.trade,
            pay_type  = excluded.pay_type,
            consent_attested = v_attested
        where workers.anonymized_at is null
      returning (xmax = 0) into v_created;

      get diagnostics v_n = row_count;
      if v_n = 0 then
        v_out := v_out || jsonb_build_object('row', v_i, 'code', v_code, 'result', 'skipped', 'reason', 'anonymized');
      else
        v_out := v_out || jsonb_build_object('row', v_i, 'code', v_code,
          'result', case when v_created then 'created' else 'updated' end);
      end if;
    exception
      when check_violation or not_null_violation then
        v_out := v_out || jsonb_build_object('row', v_i, 'code', v_code, 'result', 'rejected', 'reason', 'invalid_value');
      when object_not_in_prerequisite_state then
        -- W11: pay type cannot change once the worker has a rate.
        v_out := v_out || jsonb_build_object('row', v_i, 'code', v_code, 'result', 'rejected', 'reason', 'pay_type_locked');
      when insufficient_privilege then
        v_out := v_out || jsonb_build_object('row', v_i, 'code', v_code, 'result', 'rejected', 'reason', 'not_permitted');
      when others then
        v_out := v_out || jsonb_build_object('row', v_i, 'code', v_code, 'result', 'rejected', 'reason', 'error_' || sqlstate);
    end;
  end loop;

  return v_out;
end;
$$;

commit;
