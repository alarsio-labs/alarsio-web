-- Materials: a supervisor requests material, the owner or a project manager decides. ADR-063.
-- The refusals are the point: who may not request, who may not decide, and that approving
-- a request never moves stock.
begin;

-- Fixture (as superuser). Org A: alice owner, carol project manager, bob supervisor, dave
-- accountant, frank supervisor. Org B: eve owner.
-- Site 1: the owner's, approved. bob and carol are assigned. Material M1.
-- Site 2: carol's, so pending. bob is assigned. Material M2.
-- Site 3: the owner's, approved. bob is assigned, carol is not. Material M3.
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@x'),
  ('b0000000-0000-0000-0000-00000000000b', 'bob@x'),
  ('c0000000-0000-0000-0000-00000000000c', 'carol@x'),
  ('d0000000-0000-0000-0000-00000000000d', 'dave@x'),
  ('e0000000-0000-0000-0000-00000000000e', 'eve@x'),
  ('f0000000-0000-0000-0000-00000000000f', 'frank@x');
insert into public.organizations (id, name, created_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Org A', 'a0000000-0000-0000-0000-00000000000a'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Org B', 'e0000000-0000-0000-0000-00000000000e');
insert into public.memberships (org_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', 'owner'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000c', 'project_manager'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'supervisor'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000d', 'accountant'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-00000000000f', 'supervisor'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-00000000000e', 'owner');
insert into public.sites (id, org_id, name, address, latitude, longitude, created_by) values
  ('51000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Site 1', 'x', 19.0, 73.0, 'a0000000-0000-0000-0000-00000000000a'),
  ('51000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'Site 2 pending', 'x', 19.1, 73.1, 'c0000000-0000-0000-0000-00000000000c'),
  ('51000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'Site 3', 'x', 19.2, 73.2, 'a0000000-0000-0000-0000-00000000000a');
insert into public.site_assignments (org_id, site_id, user_id, assigned_by)
select 'aaaaaaaa-0000-0000-0000-000000000001', s, 'b0000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-00000000000a'
  from unnest(array['51000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000002',
                    '51000000-0000-0000-0000-000000000003']::uuid[]) s;
insert into public.site_assignments (org_id, site_id, user_id, assigned_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000c', 'a0000000-0000-0000-0000-00000000000a');
insert into public.materials (id, org_id, site_id, name, unit, created_by) values
  ('3a000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'Cement', 'bag', 'a0000000-0000-0000-0000-00000000000a'),
  ('3a000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000002', 'Cement', 'bag', 'a0000000-0000-0000-0000-00000000000a'),
  ('3a000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000003', 'Sand', 'tonne', 'a0000000-0000-0000-0000-00000000000a');
-- The add-on is on throughout; module_switches_test.sql covers it switched off (ADR-092).
insert into public.org_modules (org_id, module, enabled) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'material_requests', true);

-- ================================================================ 1. who may request
do $$
declare s text; n int; v_status text; v_by uuid;
begin
  -- The supervisor assigned to the approved site 1 may.
  perform test_as('b0000000-0000-0000-0000-00000000000b');
  insert into public.material_requests (id, org_id, site_id, material_id, quantity, note, requested_by)
  values ('c1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001',
          '51000000-0000-0000-0000-000000000001', '3a000000-0000-0000-0000-000000000001', 40, 'For the slab', 'b0000000-0000-0000-0000-00000000000b');
  select status, requested_by into v_status, v_by from public.material_requests where id = 'c1000000-0000-0000-0000-000000000001';
  perform test_assert(v_status = 'pending' and v_by = 'b0000000-0000-0000-0000-00000000000b',
    '[1.01] an assigned supervisor can request, and it starts pending');
  reset role;

  -- A supervisor not assigned to the site.
  perform test_as('f0000000-0000-0000-0000-00000000000f');
  begin
    insert into public.material_requests (org_id, site_id, material_id, quantity, requested_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001',
            '3a000000-0000-0000-0000-000000000001', 5, 'f0000000-0000-0000-0000-00000000000f');
    s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '42501', '[1.02] a supervisor not assigned to the site cannot request, got ' || coalesce(s, 'no error'));
  reset role;

  -- A site the owner has not approved takes no request, though bob is assigned to it.
  perform test_as('b0000000-0000-0000-0000-00000000000b');
  begin
    insert into public.material_requests (org_id, site_id, material_id, quantity, requested_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000002',
            '3a000000-0000-0000-0000-000000000002', 5, 'b0000000-0000-0000-0000-00000000000b');
    s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '42501', '[1.03] nobody can request on a site the owner has not approved, got ' || coalesce(s, 'no error'));
  reset role;

  -- Only a supervisor records on a site: the owner, a project manager and an accountant do not request.
  perform test_as('a0000000-0000-0000-0000-00000000000a');
  begin
    insert into public.material_requests (org_id, site_id, material_id, quantity, requested_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001',
            '3a000000-0000-0000-0000-000000000001', 5, 'a0000000-0000-0000-0000-00000000000a');
    s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '42501', '[1.04] the owner does not request, got ' || coalesce(s, 'no error'));
  reset role;
  perform test_as('c0000000-0000-0000-0000-00000000000c');
  begin
    insert into public.material_requests (org_id, site_id, material_id, quantity, requested_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001',
            '3a000000-0000-0000-0000-000000000001', 5, 'c0000000-0000-0000-0000-00000000000c');
    s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '42501', '[1.05] a project manager does not request, got ' || coalesce(s, 'no error'));
  reset role;
  perform test_as('d0000000-0000-0000-0000-00000000000d');
  begin
    insert into public.material_requests (org_id, site_id, material_id, quantity, requested_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001',
            '3a000000-0000-0000-0000-000000000001', 5, 'd0000000-0000-0000-0000-00000000000d');
    s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '42501', '[1.06] an accountant does not request, got ' || coalesce(s, 'no error'));
  reset role;

  -- No one can put another person's name on a request.
  perform test_as('b0000000-0000-0000-0000-00000000000b');
  begin
    insert into public.material_requests (org_id, site_id, material_id, quantity, requested_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001',
            '3a000000-0000-0000-0000-000000000001', 5, 'f0000000-0000-0000-0000-00000000000f');
    s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '42501', '[1.07] a request cannot be made in another person''s name, got ' || coalesce(s, 'no error'));

  -- A request cannot name a decision.
  begin
    insert into public.material_requests (org_id, site_id, material_id, quantity, requested_by, status)
    values ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001',
            '3a000000-0000-0000-0000-000000000001', 5, 'b0000000-0000-0000-0000-00000000000b', 'approved');
    s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '42501', '[1.08] a client cannot insert an approved request, got ' || coalesce(s, 'no error'));

  -- A material from a different site fails, even on a site the supervisor may record on.
  begin
    insert into public.material_requests (org_id, site_id, material_id, quantity, requested_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001',
            '3a000000-0000-0000-0000-000000000003', 5, 'b0000000-0000-0000-0000-00000000000b');
    s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '23503', '[1.09] a material from another site fails, got ' || coalesce(s, 'no error'));

  -- The quantity must be above zero.
  begin
    insert into public.material_requests (org_id, site_id, material_id, quantity, requested_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001',
            '3a000000-0000-0000-0000-000000000001', 0, 'b0000000-0000-0000-0000-00000000000b');
    s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '23514', '[1.10] a zero quantity fails, got ' || coalesce(s, 'no error'));
  begin
    insert into public.material_requests (org_id, site_id, material_id, quantity, requested_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001',
            '3a000000-0000-0000-0000-000000000001', -3, 'b0000000-0000-0000-0000-00000000000b');
    s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '23514', '[1.11] a negative quantity fails, got ' || coalesce(s, 'no error'));
  reset role;

  select count(*) into n from public.material_requests;
  perform test_assert(n = 1, '[1.12] only the one good request exists, got ' || n);
end $$;

-- ================================================================ 2. who may see them
do $$
declare n int;
begin
  perform test_as('b0000000-0000-0000-0000-00000000000b');
  select count(*) into n from public.material_requests;
  perform test_assert(n = 1, '[2.01] the supervisor on the site sees the request');
  reset role;
  perform test_as('c0000000-0000-0000-0000-00000000000c');
  select count(*) into n from public.material_requests;
  perform test_assert(n = 1, '[2.02] a project manager on the site sees it');
  reset role;
  perform test_as('f0000000-0000-0000-0000-00000000000f');
  select count(*) into n from public.material_requests;
  perform test_assert(n = 0, '[2.03] a supervisor not on the site sees none');
  reset role;
  perform test_as('e0000000-0000-0000-0000-00000000000e');
  select count(*) into n from public.material_requests;
  perform test_assert(n = 0, '[2.04] another organisation sees none');
  reset role;
end $$;

-- ================================================================ 3. no direct change
do $$
declare s text; v_status text;
begin
  -- Not even the person who made it, and not a manager: only the function decides.
  perform test_as('b0000000-0000-0000-0000-00000000000b');
  begin update public.material_requests set quantity = 1 where id = 'c1000000-0000-0000-0000-000000000001'; s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '42501', '[3.01] the supervisor cannot edit a request, got ' || coalesce(s, 'no error'));
  begin delete from public.material_requests where id = 'c1000000-0000-0000-0000-000000000001'; s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '42501', '[3.02] the supervisor cannot delete a request, got ' || coalesce(s, 'no error'));
  reset role;

  perform test_as('c0000000-0000-0000-0000-00000000000c');
  begin update public.material_requests set status = 'approved' where id = 'c1000000-0000-0000-0000-000000000001'; s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '42501', '[3.03] a project manager cannot approve by updating the column, got ' || coalesce(s, 'no error'));
  reset role;

  perform test_as('a0000000-0000-0000-0000-00000000000a');
  begin update public.material_requests set status = 'approved' where id = 'c1000000-0000-0000-0000-000000000001'; s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '42501', '[3.04] the owner cannot approve by updating the column either, got ' || coalesce(s, 'no error'));
  reset role;

  select status into v_status from public.material_requests where id = 'c1000000-0000-0000-0000-000000000001';
  perform test_assert(v_status = 'pending', '[3.05] the request is still pending');
end $$;

-- ================================================================ 4. who may decide
do $$
declare s text; v_status text;
begin
  perform test_as('b0000000-0000-0000-0000-00000000000b');
  begin perform review_material_request('c1000000-0000-0000-0000-000000000001', 'approved'); s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '42501', '[4.01] a supervisor cannot approve, got ' || coalesce(s, 'no error'));
  reset role;

  perform test_as('f0000000-0000-0000-0000-00000000000f');
  begin perform review_material_request('c1000000-0000-0000-0000-000000000001', 'approved'); s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '42501', '[4.02] a supervisor on another site cannot approve, got ' || coalesce(s, 'no error'));
  reset role;

  perform test_as('d0000000-0000-0000-0000-00000000000d');
  begin perform review_material_request('c1000000-0000-0000-0000-000000000001', 'approved'); s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '42501', '[4.03] an accountant cannot approve, got ' || coalesce(s, 'no error'));
  reset role;

  perform test_as('e0000000-0000-0000-0000-00000000000e');
  begin perform review_material_request('c1000000-0000-0000-0000-000000000001', 'approved'); s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '42501', '[4.04] another organisation''s owner cannot approve, got ' || coalesce(s, 'no error'));
  reset role;

  perform test_as('a0000000-0000-0000-0000-00000000000a');
  begin perform review_material_request('99999999-0000-0000-0000-000000000009', 'approved'); s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '42501', '[4.05] an unknown request gives the same answer, got ' || coalesce(s, 'no error'));
  begin perform review_material_request('c1000000-0000-0000-0000-000000000001', 'maybe'); s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '22023', '[4.06] a decision other than approved or rejected fails, got ' || coalesce(s, 'no error'));
  reset role;

  perform test_as_anon();
  begin perform review_material_request('c1000000-0000-0000-0000-000000000001', 'approved'); s := null;
  exception when others then s := sqlstate; end;
  reset role;
  perform test_assert(s in ('42501', '28000'), '[4.07] nobody signed in cannot approve, got ' || coalesce(s, 'no error'));

  select status into v_status from public.material_requests where id = 'c1000000-0000-0000-0000-000000000001';
  perform test_assert(v_status = 'pending', '[4.08] the request is still pending after every refusal');
end $$;

-- ================================================================ 5. deciding
do $$
declare s text; v_status text; v_by uuid; v_at timestamptz; v_reason text;
begin
  -- A rejection needs a reason.
  perform test_as('c0000000-0000-0000-0000-00000000000c');
  begin perform review_material_request('c1000000-0000-0000-0000-000000000001', 'rejected'); s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '22023', '[5.01] a rejection with no reason fails, got ' || coalesce(s, 'no error'));
  begin perform review_material_request('c1000000-0000-0000-0000-000000000001', 'rejected', '   '); s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '22023', '[5.02] a rejection with a blank reason fails, got ' || coalesce(s, 'no error'));
  begin perform review_material_request('c1000000-0000-0000-0000-000000000001', 'rejected', repeat('x', 1001)); s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '22023', '[5.03] a rejection with a reason over 1000 characters fails, got ' || coalesce(s, 'no error'));
  reset role;
  select status into v_status from public.material_requests where id = 'c1000000-0000-0000-0000-000000000001';
  perform test_assert(v_status = 'pending', '[5.04] still pending after the failed rejections');

  -- A project manager on the site approves.
  perform test_as('c0000000-0000-0000-0000-00000000000c');
  perform review_material_request('c1000000-0000-0000-0000-000000000001', 'approved');
  reset role;
  select status, reviewed_by, reviewed_at, reason into v_status, v_by, v_at, v_reason
    from public.material_requests where id = 'c1000000-0000-0000-0000-000000000001';
  perform test_assert(v_status = 'approved' and v_by = 'c0000000-0000-0000-0000-00000000000c' and v_at is not null and v_reason is null,
    '[5.05] a project manager on the site approves, and the decision is stamped');

  -- The same decision again does nothing. The opposite one is refused.
  perform test_as('c0000000-0000-0000-0000-00000000000c');
  perform review_material_request('c1000000-0000-0000-0000-000000000001', 'approved');
  begin perform review_material_request('c1000000-0000-0000-0000-000000000001', 'rejected', 'Changed my mind'); s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '55000', '[5.06] a decided request cannot be changed, got ' || coalesce(s, 'no error'));
  reset role;
  select status, reviewed_by into v_status, v_by from public.material_requests where id = 'c1000000-0000-0000-0000-000000000001';
  perform test_assert(v_status = 'approved' and v_by = 'c0000000-0000-0000-0000-00000000000c',
    '[5.07] a repeat leaves the decision as it was');
end $$;

-- ================================================================ 6. the owner, and a project manager off the site
do $$
declare s text; v_status text; v_reason text;
begin
  perform test_as('b0000000-0000-0000-0000-00000000000b');
  insert into public.material_requests (id, org_id, site_id, material_id, quantity, requested_by)
  values ('c1000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001',
          '51000000-0000-0000-0000-000000000003', '3a000000-0000-0000-0000-000000000003', 2.5, 'b0000000-0000-0000-0000-00000000000b');
  reset role;

  -- carol is not assigned to site 3.
  perform test_as('c0000000-0000-0000-0000-00000000000c');
  begin perform review_material_request('c1000000-0000-0000-0000-000000000003', 'approved'); s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '42501', '[6.01] a project manager not on the site cannot decide, got ' || coalesce(s, 'no error'));
  reset role;

  perform test_as('a0000000-0000-0000-0000-00000000000a');
  perform review_material_request('c1000000-0000-0000-0000-000000000003', 'rejected', 'Use the stock on site 1');
  reset role;
  select status, reason into v_status, v_reason from public.material_requests where id = 'c1000000-0000-0000-0000-000000000003';
  perform test_assert(v_status = 'rejected' and v_reason = 'Use the stock on site 1', '[6.02] the owner rejects with a reason, and it is kept');

  perform test_as('a0000000-0000-0000-0000-00000000000a');
  begin perform review_material_request('c1000000-0000-0000-0000-000000000003', 'approved'); s := null;
  exception when others then s := sqlstate; end;
  reset role;
  perform test_assert(s = '55000', '[6.03] a rejected request cannot be approved later, got ' || coalesce(s, 'no error'));
end $$;

-- ================================================================ 7. approving moves no stock
do $$
declare v_before numeric; v_after numeric; n_before int; n_after int;
begin
  perform test_as('b0000000-0000-0000-0000-00000000000b');
  perform apply_material_transaction('d1000000-0000-0000-0000-000000000001', '3a000000-0000-0000-0000-000000000001',
    'receipt', 10, current_date, null);
  insert into public.material_requests (id, org_id, site_id, material_id, quantity, requested_by)
  values ('c1000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001',
          '51000000-0000-0000-0000-000000000001', '3a000000-0000-0000-0000-000000000001', 500, 'b0000000-0000-0000-0000-00000000000b');
  reset role;

  select balance into v_before from public.material_balances where material_id = '3a000000-0000-0000-0000-000000000001';
  select count(*) into n_before from public.material_transactions;
  perform test_assert(v_before = 10, '[7.01] the balance is what the receipt made it, got ' || v_before);

  perform test_as('a0000000-0000-0000-0000-00000000000a');
  perform review_material_request('c1000000-0000-0000-0000-000000000004', 'approved');
  reset role;

  select balance into v_after from public.material_balances where material_id = '3a000000-0000-0000-0000-000000000001';
  select count(*) into n_after from public.material_transactions;
  perform test_assert(v_after = v_before, '[7.02] approving a request does not change material_balances, got ' || v_after);
  perform test_assert(n_after = n_before, '[7.03] approving a request writes no material transaction');
end $$;

-- ================================================================ 8. the phone's handler
do $$
declare r public.sync_result; s text; n int; v jsonb;
begin
  perform test_as('b0000000-0000-0000-0000-00000000000b');
  r := sync_material_requests('c2000000-0000-0000-0000-000000000001',
    '{"material_id": "3a000000-0000-0000-0000-000000000001", "quantity": 12.5, "note": "Urgent"}'::jsonb);
  perform test_assert(r.verdict = 'accepted', '[8.01] the handler accepts a request');
  r := sync_material_requests('c2000000-0000-0000-0000-000000000001',
    '{"material_id": "3a000000-0000-0000-0000-000000000001", "quantity": 12.5, "note": "Urgent"}'::jsonb);
  perform test_assert(r.verdict = 'accepted', '[8.02] a retried push is accepted again');
  reset role;
  select count(*) into n from public.material_requests where id = 'c2000000-0000-0000-0000-000000000001';
  perform test_assert(n = 1, '[8.03] a retried push does not make a second request, got ' || n);

  perform test_as('b0000000-0000-0000-0000-00000000000b');
  begin
    perform sync_material_requests('c2000000-0000-0000-0000-000000000001',
      '{"material_id": "3a000000-0000-0000-0000-000000000001", "quantity": 99}'::jsonb);
    s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '23505', '[8.04] the same id with other content is a duplicate, got ' || coalesce(s, 'no error'));
  begin
    perform sync_material_requests('c2000000-0000-0000-0000-000000000002', '{"material_id": "3a000000-0000-0000-0000-000000000001"}'::jsonb);
    s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '22023', '[8.05] a payload with no quantity fails, got ' || coalesce(s, 'no error'));
  reset role;

  -- Through sync_push, where the verdicts are what the phone reads.
  perform test_as('f0000000-0000-0000-0000-00000000000f');
  v := sync_push(jsonb_build_object('version', 1, 'device_id', 'd1', 'records', jsonb_build_array(
    jsonb_build_object('entity', 'material_requests', 'record_id', 'c2000000-0000-0000-0000-000000000003',
      'payload', '{"material_id": "3a000000-0000-0000-0000-000000000001", "quantity": 3}'::jsonb))));
  reset role;
  perform test_assert(v -> 'results' -> 0 ->> 'verdict' = 'rejected' and v -> 'results' -> 0 ->> 'reason' = 'permission_denied',
    '[8.06] a supervisor not on the site is rejected as permission_denied, got ' || (v -> 'results' -> 0)::text);

  perform test_as('b0000000-0000-0000-0000-00000000000b');
  v := sync_push(jsonb_build_object('version', 1, 'device_id', 'd1', 'records', jsonb_build_array(
    jsonb_build_object('entity', 'material_requests', 'record_id', 'c2000000-0000-0000-0000-000000000004',
      'payload', '{"material_id": "3a000000-0000-0000-0000-000000000001", "quantity": 0}'::jsonb),
    jsonb_build_object('entity', 'material_requests', 'record_id', 'c2000000-0000-0000-0000-000000000005',
      'payload', '{"material_id": "3a000000-0000-0000-0000-000000000002", "quantity": 4}'::jsonb),
    jsonb_build_object('entity', 'material_requests', 'record_id', 'c2000000-0000-0000-0000-000000000006',
      'payload', '{"material_id": "3a000000-0000-0000-0000-000000000001", "quantity": 4}'::jsonb))));
  reset role;
  perform test_assert(v -> 'results' -> 0 ->> 'verdict' = 'rejected' and v -> 'results' -> 0 ->> 'reason' = 'invalid_input',
    '[8.07] a zero quantity is rejected as invalid_input, got ' || (v -> 'results' -> 0)::text);
  perform test_assert(v -> 'results' -> 1 ->> 'verdict' = 'rejected' and v -> 'results' -> 1 ->> 'reason' = 'permission_denied',
    '[8.08] a pending site is rejected as permission_denied, got ' || (v -> 'results' -> 1)::text);
  perform test_assert(v -> 'results' -> 2 ->> 'verdict' = 'accepted', '[8.09] a good record in the same batch is accepted');
end $$;

-- ================================================================ 9. audit
do $$
declare n int;
begin
  select count(*) into n from public.audit_log where table_name = 'material_requests' and operation = 'INSERT';
  perform test_assert(n >= 1, '[9.01] a request is audited when made');
  select count(*) into n from public.audit_log where table_name = 'material_requests' and operation = 'UPDATE';
  perform test_assert(n >= 1, '[9.02] a decision is audited');
end $$;

-- ================================================================ dashboard reads (#469)
insert into public.material_transactions (org_id, site_id, material_id, kind, quantity, occurred_on, recorded_by)
select "org", "site", "material", k, q, current_date, "who"
  from (values ('aaaaaaaa-0000-0000-0000-000000000001'::uuid, '51000000-0000-0000-0000-000000000001'::uuid,
                '3a000000-0000-0000-0000-000000000001'::uuid, 'a0000000-0000-0000-0000-00000000000a'::uuid)) f ("org", "site", "material", "who"),
       (values ('receipt', 50), ('usage', 4), ('usage', 2.5)) v (k, q);

do $$
declare used numeric; counted bigint; direct bigint; n bigint;
begin
  perform test_as('a0000000-0000-0000-0000-00000000000a');
  select sum(quantity) into used from public.material_used_days
   where site_id = '51000000-0000-0000-0000-000000000001' and used_on = current_date;
  select coalesce(sum(requests), 0) into counted from public.material_request_counts;
  select count(*) into direct from public.material_requests;
  reset role;
  perform test_assert(used = 6.5, 'only usage is counted as used: ' || coalesce(used::text, 'nothing'));
  perform test_assert(counted = direct and direct > 0, 'every request is counted once: ' || counted || ' of ' || direct);

  -- The owner of another organisation reads neither.
  perform test_as('e0000000-0000-0000-0000-00000000000e');
  select (select count(*) from public.material_used_days) + (select count(*) from public.material_request_counts) into n;
  reset role;
  perform test_assert(n = 0, 'another organisation reads nothing: ' || n);
end $$;

rollback;
