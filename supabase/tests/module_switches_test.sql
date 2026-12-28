-- Add-on module switches (#467, ADR-092): who may switch, and what a switched-off module refuses.
-- Material requests is the add-on used to prove the write paths.
begin;

-- Org A: owner a01, project manager a02, supervisor a03, accountant a05. Org B: owner b01.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000a01', 'owner-a@test.local'),
  ('00000000-0000-0000-0000-000000000a02', 'pm-a@test.local'),
  ('00000000-0000-0000-0000-000000000a03', 'sup-a@test.local'),
  ('00000000-0000-0000-0000-000000000a05', 'acct-a@test.local'),
  ('00000000-0000-0000-0000-000000000b01', 'owner-b@test.local');
insert into public.organizations (id, name, created_by) values
  ('10000000-0000-0000-0000-00000000000a', 'Org A', '00000000-0000-0000-0000-000000000a01'),
  ('10000000-0000-0000-0000-00000000000b', 'Org B', '00000000-0000-0000-0000-000000000b01');
insert into public.memberships (org_id, user_id, role) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000a01', 'owner'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000a02', 'project_manager'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000a03', 'supervisor'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000a05', 'accountant'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000b01', 'owner');
insert into public.sites (id, org_id, name, address, latitude, longitude, created_by) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-00000000000a', 'A One', 'Pune', 19, 73, '00000000-0000-0000-0000-000000000a01');
insert into public.site_assignments (org_id, site_id, user_id, assigned_by) values
  ('10000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000a03', '00000000-0000-0000-0000-000000000a01');
insert into public.materials (id, org_id, site_id, name, unit, created_by) values
  ('3a000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-0000000000a1', 'Cement', 'bag', '00000000-0000-0000-0000-000000000a01');

-- Run one statement as a user: 'ok' or the SQLSTATE.
create function public.ms_try(p_user uuid, p_sql text) returns text language plpgsql as $$
declare s text := 'ok';
begin
  perform test_as(p_user);
  begin execute p_sql; exception when others then s := sqlstate; end;
  execute 'reset role';
  return s;
end $$;

create function public.ms_set(p_by uuid, p_module text, p_enabled boolean) returns text language sql as $$
  select public.ms_try(p_by, format('select public.set_module_enabled(%L, %L, %L)',
    '10000000-0000-0000-0000-00000000000a', p_module, p_enabled));
$$;

create function public.ms_enabled(p_user uuid, p_module text) returns boolean language plpgsql as $$
declare r boolean;
begin
  perform test_as(p_user);
  r := public.module_enabled('10000000-0000-0000-0000-00000000000a', p_module);
  execute 'reset role';
  return r;
end $$;

-- The supervisor's phone sends one request; the answer is "verdict/reason".
create function public.ms_push(p_record uuid, p_quantity int) returns text language plpgsql as $$
declare v jsonb;
begin
  perform test_as('00000000-0000-0000-0000-000000000a03');
  v := public.sync_push(jsonb_build_object('version', 1, 'device_id', 'd1', 'records', jsonb_build_array(
    jsonb_build_object('entity', 'material_requests', 'record_id', p_record, 'payload',
      jsonb_build_object('material_id', '3a000000-0000-0000-0000-000000000001', 'quantity', p_quantity)))));
  execute 'reset role';
  return concat_ws('/', v -> 'results' -> 0 ->> 'verdict', v -> 'results' -> 0 ->> 'reason');
end $$;

do $$
declare
  v_owner   constant uuid := '00000000-0000-0000-0000-000000000a01';
  v_pm      constant uuid := '00000000-0000-0000-0000-000000000a02';
  v_sup     constant uuid := '00000000-0000-0000-0000-000000000a03';
  v_acct    constant uuid := '00000000-0000-0000-0000-000000000a05';
  v_owner_b constant uuid := '00000000-0000-0000-0000-000000000b01';
  v_first   constant uuid := 'c1000000-0000-0000-0000-000000000001';
  v_second  constant uuid := 'c1000000-0000-0000-0000-000000000002';
  v_insert  constant text := $q$insert into public.material_requests (org_id, site_id, material_id, quantity, requested_by)
    values ('10000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-0000000000a1',
            '3a000000-0000-0000-0000-000000000001', 7, '00000000-0000-0000-0000-000000000a03')$q$;
  v_approve constant text := format('select public.review_material_request(%L, %L)', v_first, 'approved');
  v_reject  constant text := format('select public.review_material_request(%L, %L, %L)', v_first, 'rejected', 'No');
  n int;
  k text;
begin
  -- 1. off until the owner says otherwise
  perform test_assert(not ms_enabled(v_owner, 'material_requests'), '[1.01] no row means off');
  perform test_assert(ms_push(v_first, 5) = 'rejected/module_off', '[1.02] a push is refused by name: ' || ms_push(v_first, 5));
  perform test_assert(ms_try(v_sup, v_insert) = '42501', '[1.03] a direct insert is refused');
  select count(*) into n from public.material_requests;
  perform test_assert(n = 0, '[1.04] nothing was written');

  -- 2. who may switch
  foreach k in array array[v_pm, v_sup, v_acct, v_owner_b]::text[] loop
    perform test_assert(ms_set(k::uuid, 'material_requests', true) = '42501', '[2.01] only this owner may switch, not ' || k);
  end loop;
  foreach k in array array['attendance', 'materials', 'cash_book', 'nonsense', ''] loop
    perform test_assert(ms_set(v_owner, k, false) = '22023', '[2.02] no switch for a core or unknown module: ' || k);
  end loop;
  perform test_assert(ms_set(v_owner, null, true) = '22023', '[2.03] a module is required');
  perform test_assert(ms_set(v_owner, 'store', null) = '22023', '[2.04] a setting is required');
  perform test_assert(ms_try(v_owner, $q$insert into public.org_modules (org_id, module, enabled)
    values ('10000000-0000-0000-0000-00000000000a', 'store', true)$q$) = '42501', '[2.05] no client inserts a switch');
  perform test_assert(not has_function_privilege('anon', 'public.set_module_enabled(uuid, text, boolean)', 'execute')
    and not has_function_privilege('anon', 'public.module_enabled(uuid, text)', 'execute'), '[2.06] nothing for anon');

  -- 3. on: every member sees it, nobody else does
  perform test_assert(ms_set(v_owner, 'material_requests', true) = 'ok', '[3.01] the owner switches it on');
  foreach k in array array[v_owner, v_pm, v_sup, v_acct]::text[] loop
    perform test_assert(ms_enabled(k::uuid, 'material_requests'), '[3.02] on for member ' || k);
  end loop;
  perform test_assert(not ms_enabled(v_owner_b, 'material_requests'), '[3.03] false for a non-member');
  perform test_assert(not ms_enabled(v_owner, 'store'), '[3.04] the other add-ons stay off');
  perform test_as(v_sup);
  select count(*) into n from public.org_modules;
  execute 'reset role';
  perform test_assert(n = 1, '[3.05] a member reads the switches');
  perform test_as(v_owner_b);
  select count(*) into n from public.org_modules;
  execute 'reset role';
  perform test_assert(n = 0, '[3.06] another organisation reads none');
  perform test_assert(ms_try(v_owner, 'update public.org_modules set enabled = false') = '42501', '[3.07] no client updates a switch');
  perform test_assert(ms_try(v_owner, 'delete from public.org_modules') = '42501', '[3.08] no client deletes a switch');
  perform test_assert(ms_push(v_first, 5) = 'accepted', '[3.09] the same record is accepted once on');

  -- 4. off again: writes refused, nothing lost
  perform test_assert(ms_set(v_owner, 'material_requests', false) = 'ok', '[4.01] the owner switches it off');
  perform test_assert(ms_push(v_second, 6) = 'rejected/module_off', '[4.02] a new request is refused');
  perform test_assert(ms_push(v_first, 5) = 'accepted', '[4.03] a retry of an accepted request still succeeds');
  perform test_assert(ms_try(v_sup, v_insert) = '42501', '[4.04] a direct insert is refused');
  perform test_assert(ms_try(v_owner, v_approve) = 'PS411', '[4.05] a decision is refused');
  perform test_assert(ms_try(v_sup, v_approve) = '42501', '[4.06] someone who may not decide learns nothing of the switch');
  perform test_as(v_sup);
  select count(*) into n from public.material_requests where status = 'pending';
  execute 'reset role';
  perform test_assert(n = 1, '[4.07] the old request is still there to read');

  -- 5. on again: everything is back
  perform test_assert(ms_set(v_owner, 'material_requests', true) = 'ok', '[5.01] on again');
  perform test_assert(ms_push(v_second, 6) = 'accepted', '[5.02] the refused record is accepted when sent again');
  perform test_assert(ms_try(v_sup, v_insert) = 'ok', '[5.03] a direct insert works');
  perform test_assert(ms_try(v_owner, v_approve) = 'ok', '[5.04] the old request can be decided');
  select count(*) into n from public.material_requests;
  perform test_assert(n = 3, '[5.05] no request was lost, got ' || n);
  perform test_assert(ms_set(v_owner, 'material_requests', false) = 'ok' and ms_try(v_owner, v_approve) = 'ok'
    and ms_try(v_owner, v_reject) = 'PS411', '[5.06] a repeated decision is still safe while off');

  -- 6. audit: each real change once, with the module and both settings
  select count(*) into n from public.audit_log where table_name = 'org_modules';
  perform test_assert(n = 4, '[6.01] four changes, four audit rows, got ' || n);
  perform test_assert(ms_set(v_owner, 'material_requests', false) = 'ok', '[6.02] the same setting again is fine');
  select count(*) into n from public.audit_log where table_name = 'org_modules';
  perform test_assert(n = 4, '[6.03] and writes no audit row');
  perform test_assert(exists (select 1 from public.audit_log where table_name = 'org_modules' and actor_id = v_owner
    and new_data ->> 'module' = 'material_requests' and old_data ->> 'enabled' = 'true' and new_data ->> 'enabled' = 'false'),
    '[6.04] the audit row shows what was switched');
end $$;

rollback;
