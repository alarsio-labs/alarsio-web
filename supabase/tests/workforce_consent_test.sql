begin;

insert into auth.users(id, email) values ('a0000000-0000-0000-0000-00000000000a', 'owner@example.test');
insert into public.organizations(id, name, created_by)
values ('aaaaaaaa-0000-0000-0000-000000000001', 'Consent fixture', 'a0000000-0000-0000-0000-00000000000a');
insert into public.memberships(org_id, user_id, role)
values ('aaaaaaaa-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', 'owner');

do $$
declare
  v_org uuid := 'aaaaaaaa-0000-0000-0000-000000000001';
  v_owner uuid := 'a0000000-0000-0000-0000-00000000000a';
  v_worker uuid;
  v_count integer := 0;
  v_results jsonb;
begin
  perform test_as(v_owner);
  begin
    insert into public.workers(org_id, full_name, phone, trade, pay_type)
    values (v_org, 'Fixture name', '9876543210', 'mason', 'daily');
  exception when sqlstate 'PT428' then v_count := v_count + 1;
  end;
  insert into public.workers(org_id, full_name, phone, trade, pay_type, consent_attested)
  values (v_org, 'Fixture name', '9876543210', 'mason', 'daily', true) returning id into v_worker;
  begin
    update public.workers set phone = '9876543211' where id = v_worker;
  exception when sqlstate 'PT428' then v_count := v_count + 1;
  end;
  begin
    update public.workers set consent_recorded_at = now() where id = v_worker;
  exception when insufficient_privilege then v_count := v_count + 1;
  end;
  v_results := public.import_workers(v_org, '[{"code":"BULK-1","full_name":"Bulk fixture","phone":"9876543210","trade":"mason","pay_type":"daily"}]');
  perform test_assert(v_results -> 0 ->> 'reason' = 'consent_required', 'bulk import needs worker consent');
  perform test_assert(v_count = 3, 'direct entry, phone edit and forged timestamps are refused');
  perform test_assert(exists (select 1 from public.workers where id = v_worker and consent_recorded_by = v_owner
    and consent_recorded_at = now() and consent_attested = false), 'database stamps the evidence and consumes attestation');
  perform public.anonymize_worker(v_worker);
  reset role;
  perform test_assert(exists (select 1 from public.workers where id = v_worker and phone is null and consent_recorded_at is null),
    'withdrawal clears live identifying fields and consent evidence');
end $$;

rollback;
