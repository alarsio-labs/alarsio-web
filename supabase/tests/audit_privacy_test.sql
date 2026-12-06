begin;

do $$
declare
  v_actor uuid := 'a0000000-0000-0000-0000-00000000000a';
  v_old uuid := gen_random_uuid();
  v_recent uuid := gen_random_uuid();
  v_safe jsonb;
  v_blocked boolean := false;
begin
  v_safe := public.minimize_audit_snapshot(jsonb_build_object(
    'id', v_actor, 'full_name', 'Fixture name', 'phone', '9876543210', 'email', 'fixture@example.test',
    'note', 'Fixture note', 'status', 'active', 'amount_paise', 1500, 'created_at', now(),
    'check_in_lat', 12.345678, 'check_out_lng', -45.126789, 'profile_photo', 'fixture/path'
  ));
  perform test_assert(v_safe = jsonb_build_object('id', v_actor, 'created_at', now(), 'status', 'active',
    'amount_paise', 1500, 'check_in_lat', 12.35, 'check_out_lng', -45.13), 'keeps typed audit facts and coarsens GPS');
  perform test_assert(public.minimize_audit_snapshot(v_safe) = v_safe, 'historical rewrite is idempotent');

  begin
    insert into public.audit_log (table_name, row_id, operation, new_data)
      values ('profiles', v_recent, 'INSERT', '{"full_name":"Fixture"}');
  exception when check_violation then v_blocked := true;
  end;
  perform test_assert(v_blocked, 'unprojected snapshots cannot be written');

  insert into public.audit_log (table_name, row_id, actor_id, operation, new_data, occurred_at)
    values ('workers', v_old, v_actor, 'INSERT', v_safe, now() - interval '3 years 1 day'),
      ('workers', v_recent, v_actor, 'INSERT', v_safe, now() - interval '3 years' + interval '1 second');
  perform test_assert(not has_function_privilege('anon', 'public.run_audit_retention()', 'execute')
    and not has_function_privilege('authenticated', 'public.run_audit_retention()', 'execute'),
    'audit retention runs only as the database operator');
  perform public.run_audit_retention();
  perform test_assert(not exists (select 1 from public.audit_log where row_id = v_old), 'scheduled expiry removes older events');
  perform test_assert(exists (select 1 from public.audit_log where row_id = v_recent and actor_id = v_actor),
    'scheduled expiry preserves events inside the three-year floor');
end $$;

rollback;
