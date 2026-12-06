-- Sites: the owner approves or rejects a site a project manager created. ADR-062.
-- A pending or rejected site takes no field data; only the owner decides.
begin;

-- Fixture (as superuser). Org A: alice owner, carol project manager, bob supervisor, dave accountant.
-- Org B: eve owner. Site 1 is the owner's and approved; site 2 is carol's and pending.
-- bob is assigned to both, so any refusal below comes from the approval, not from access.
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@x'),
  ('b0000000-0000-0000-0000-00000000000b', 'bob@x'),
  ('c0000000-0000-0000-0000-00000000000c', 'carol@x'),
  ('d0000000-0000-0000-0000-00000000000d', 'dave@x'),
  ('e0000000-0000-0000-0000-00000000000e', 'eve@x');
insert into public.organizations (id, name, created_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Org A', 'a0000000-0000-0000-0000-00000000000a'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Org B', 'e0000000-0000-0000-0000-00000000000e');
insert into public.memberships (org_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', 'owner'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000c', 'project_manager'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'supervisor'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000d', 'accountant'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-00000000000e', 'owner');
insert into public.sites (id, org_id, name, address, latitude, longitude, created_by) values
  ('51000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Owner site', 'x', 19.0, 73.0, 'a0000000-0000-0000-0000-00000000000a'),
  ('51000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'PM site', 'x', 19.1, 73.1, 'c0000000-0000-0000-0000-00000000000c'),
  ('51000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'PM site 2', 'x', 19.2, 73.2, 'c0000000-0000-0000-0000-00000000000c'),
  ('51000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'PM site 3', 'x', 19.3, 73.3, 'c0000000-0000-0000-0000-00000000000c');
insert into public.site_assignments (org_id, site_id, user_id, assigned_by)
select 'aaaaaaaa-0000-0000-0000-000000000001', s, 'b0000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-00000000000a'
  from unnest(array['51000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000002',
                    '51000000-0000-0000-0000-000000000003']::uuid[]) s;
insert into public.materials (id, org_id, site_id, name, unit, created_by) values
  ('3a000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'Cement', 'bag', 'a0000000-0000-0000-0000-00000000000a'),
  ('3a000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000002', 'Cement', 'bag', 'a0000000-0000-0000-0000-00000000000a');

-- ================================================================ 1. how a site starts
do $$
declare a text; b text; v_by uuid; v_at timestamptz; r text;
begin
  select approval_status, approved_by, approved_at into a, v_by, v_at
    from public.sites where id = '51000000-0000-0000-0000-000000000001';
  perform test_assert(a = 'approved' and v_by = 'a0000000-0000-0000-0000-00000000000a' and v_at is not null,
    '[1.01] a site the owner created is approved at once, by the owner');

  select approval_status, approved_by, approved_at, rejection_reason into a, v_by, v_at, r
    from public.sites where id = '51000000-0000-0000-0000-000000000002';
  perform test_assert(a = 'pending' and v_by is null and v_at is null and r is null,
    '[1.02] a site a project manager created is pending, with no decision on it');

  -- The real path: a client insert that asks for no row back, as the web does.
  perform test_as('c0000000-0000-0000-0000-00000000000c');
  insert into public.sites (org_id, name, address, latitude, longitude)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'Via client PM', 'x', 19.4, 73.4);
  reset role;
  select approval_status into a from public.sites where name = 'Via client PM';
  perform test_assert(a = 'pending', '[1.03] a project manager''s client insert is pending, got ' || coalesce(a, 'none'));

  perform test_as('a0000000-0000-0000-0000-00000000000a');
  insert into public.sites (org_id, name, address, latitude, longitude)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'Via client owner', 'x', 19.5, 73.5);
  reset role;
  select approval_status into a from public.sites where name = 'Via client owner';
  perform test_assert(a = 'approved', '[1.04] an owner''s client insert is approved, got ' || coalesce(a, 'none'));

  -- A client cannot name the columns: no insert or update grant on them.
  perform test_as('c0000000-0000-0000-0000-00000000000c');
  begin
    insert into public.sites (org_id, name, address, latitude, longitude, approval_status)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'Sneaky', 'x', 19.6, 73.6, 'approved');
    b := null;
  exception when others then b := sqlstate; end;
  perform test_assert(b = '42501', '[1.05] a client cannot set approval_status on insert, got ' || coalesce(b, 'no error'));
  begin
    update public.sites set approval_status = 'approved' where id = '51000000-0000-0000-0000-000000000002';
    b := null;
  exception when others then b := sqlstate; end;
  perform test_assert(b = '42501', '[1.06] a project manager cannot approve by updating the column, got ' || coalesce(b, 'no error'));
  reset role;
end $$;

-- ================================================================ 2. who may decide
do $$
declare s text; n int; a text;
begin
  -- A supervisor.
  perform test_as('b0000000-0000-0000-0000-00000000000b');
  begin perform review_site('51000000-0000-0000-0000-000000000002', 'approved'); s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '42501', '[2.01] a supervisor cannot approve, got ' || coalesce(s, 'no error'));
  reset role;

  -- A project manager, on a site they created and are assigned to.
  perform test_as('c0000000-0000-0000-0000-00000000000c');
  perform test_assert(can_manage_site('51000000-0000-0000-0000-000000000002'), '[2.02] carol manages her own site');
  begin perform review_site('51000000-0000-0000-0000-000000000002', 'approved'); s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '42501', '[2.03] a project manager cannot approve their own site, got ' || coalesce(s, 'no error'));
  begin perform review_site('51000000-0000-0000-0000-000000000002', 'rejected', 'No'); s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '42501', '[2.04] a project manager cannot reject either, got ' || coalesce(s, 'no error'));
  reset role;

  -- An accountant.
  perform test_as('d0000000-0000-0000-0000-00000000000d');
  begin perform review_site('51000000-0000-0000-0000-000000000002', 'approved'); s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '42501', '[2.05] an accountant cannot approve, got ' || coalesce(s, 'no error'));
  reset role;

  -- The owner of another organisation, and an id that does not exist: the same answer.
  perform test_as('e0000000-0000-0000-0000-00000000000e');
  begin perform review_site('51000000-0000-0000-0000-000000000002', 'approved'); s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '42501', '[2.06] another organisation''s owner cannot approve, got ' || coalesce(s, 'no error'));
  reset role;
  perform test_as('a0000000-0000-0000-0000-00000000000a');
  begin perform review_site('99999999-0000-0000-0000-000000000009', 'approved'); s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '42501', '[2.07] an unknown site gives the same answer, got ' || coalesce(s, 'no error'));
  reset role;

  -- No signed-in user.
  perform test_as_anon();
  begin perform review_site('51000000-0000-0000-0000-000000000002', 'approved'); s := null;
  exception when others then s := sqlstate; end;
  reset role;
  perform test_assert(s in ('42501', '28000'), '[2.08] nobody signed in cannot approve, got ' || coalesce(s, 'no error'));

  select approval_status into a from public.sites where id = '51000000-0000-0000-0000-000000000002';
  perform test_assert(a = 'pending', '[2.09] the site is still pending after every refusal');
end $$;

-- ================================================================ 3. a rejection needs a reason
do $$
declare s text; a text;
begin
  perform test_as('a0000000-0000-0000-0000-00000000000a');
  begin perform review_site('51000000-0000-0000-0000-000000000004', 'rejected'); s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '22023', '[3.01] a rejection with no reason fails, got ' || coalesce(s, 'no error'));
  begin perform review_site('51000000-0000-0000-0000-000000000004', 'rejected', '   '); s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '22023', '[3.02] a blank reason fails, got ' || coalesce(s, 'no error'));
  begin perform review_site('51000000-0000-0000-0000-000000000004', 'rejected', repeat('x', 1001)); s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '22023', '[3.03] a reason over 1000 characters fails, got ' || coalesce(s, 'no error'));
  begin perform review_site('51000000-0000-0000-0000-000000000004', 'maybe'); s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '22023', '[3.04] an unknown decision fails, got ' || coalesce(s, 'no error'));
  begin perform review_site('51000000-0000-0000-0000-000000000004', null); s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '22023', '[3.05] a missing decision fails, got ' || coalesce(s, 'no error'));
  reset role;
  select approval_status into a from public.sites where id = '51000000-0000-0000-0000-000000000004';
  perform test_assert(a = 'pending', '[3.06] the site is still pending after every refusal');
end $$;

-- ================================================ 4. a pending site accepts no field data
do $$
declare s text; m text; n int;
begin
  perform test_as('b0000000-0000-0000-0000-00000000000b');
  perform test_assert(has_site_access('51000000-0000-0000-0000-000000000002'), '[4.01] the assigned supervisor can still see the pending site');
  perform test_assert(not can_record_on_site('51000000-0000-0000-0000-000000000002'), '[4.02] but cannot record on it');
  perform test_assert(can_record_on_site('51000000-0000-0000-0000-000000000001'), '[4.03] and can on the approved site');

  begin
    insert into public.site_visits (id, org_id, site_id, check_in_at, check_in_lat, check_in_lng)
    values ('30000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000002',
            now() - interval '1 hour', 19.1, 73.1);
    s := null;
  exception when others then s := sqlstate; m := sqlerrm; end;
  perform test_assert(s = '42501' and m like '%row-level security%', '[4.04] no attendance check-in on a pending site, got ' || coalesce(s, 'no error'));

  begin
    insert into public.daily_reports (org_id, site_id, report_date)
    values ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000002', current_date);
    s := null;
  exception when others then s := sqlstate; m := sqlerrm; end;
  perform test_assert(s = '42501' and m like '%row-level security%', '[4.05] no daily report on a pending site, got ' || coalesce(s, 'no error'));

  begin
    perform apply_material_transaction('3b000000-0000-0000-0000-000000000002', '3a000000-0000-0000-0000-000000000002', 'receipt', 10, current_date);
    s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '42501', '[4.06] no material movement on a pending site, got ' || coalesce(s, 'no error'));

  -- The same three on the approved site work, so the refusals above come from the approval.
  insert into public.site_visits (id, org_id, site_id, check_in_at, check_in_lat, check_in_lng)
  values ('30000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001',
          now() - interval '1 hour', 19.0, 73.0);
  insert into public.daily_reports (org_id, site_id, report_date)
  values ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', current_date);
  perform apply_material_transaction('3b000000-0000-0000-0000-000000000001', '3a000000-0000-0000-0000-000000000001', 'receipt', 10, current_date);
  select count(*) into n from public.material_transactions where material_id = '3a000000-0000-0000-0000-000000000001';
  perform test_assert(n = 1, '[4.07] the approved site takes attendance, a report and a material movement');
  reset role;
end $$;

-- ================================================================ 5. the owner approves
do $$
declare s text; a text; v_by uuid; n int;
begin
  perform test_as('a0000000-0000-0000-0000-00000000000a');
  perform review_site('51000000-0000-0000-0000-000000000002', 'approved');
  reset role;

  select approval_status, approved_by into a, v_by from public.sites where id = '51000000-0000-0000-0000-000000000002';
  perform test_assert(a = 'approved' and v_by = 'a0000000-0000-0000-0000-00000000000a', '[5.01] the site is approved, by the owner');
  select count(*) into n from public.audit_log
   where table_name = 'sites' and row_id = '51000000-0000-0000-0000-000000000002' and operation = 'UPDATE'
     and actor_id = 'a0000000-0000-0000-0000-00000000000a' and new_data ->> 'approval_status' = 'approved';
  perform test_assert(n = 1, '[5.02] the approval is in the audit log, with the owner as actor, found ' || n);

  perform test_as('b0000000-0000-0000-0000-00000000000b');
  perform test_assert(can_record_on_site('51000000-0000-0000-0000-000000000002'), '[5.03] the supervisor can now record on it');
  insert into public.daily_reports (org_id, site_id, report_date)
  values ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000002', current_date);
  reset role;

  -- Repeating the decision does nothing; an approved site is final.
  perform test_as('a0000000-0000-0000-0000-00000000000a');
  perform review_site('51000000-0000-0000-0000-000000000002', 'approved');
  begin perform review_site('51000000-0000-0000-0000-000000000002', 'rejected', 'Changed my mind'); s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '55000', '[5.04] an approved site cannot be rejected, got ' || coalesce(s, 'no error'));
  reset role;
  select count(*) into n from public.audit_log
   where table_name = 'sites' and row_id = '51000000-0000-0000-0000-000000000002' and operation = 'UPDATE'
     and new_data ->> 'approval_status' is distinct from old_data ->> 'approval_status';
  perform test_assert(n = 1, '[5.05] the repeat wrote no second decision, found ' || n);
end $$;

-- ================================================================ 6. the owner rejects
do $$
declare s text; a text; r text; n int;
begin
  perform test_as('a0000000-0000-0000-0000-00000000000a');
  perform review_site('51000000-0000-0000-0000-000000000003', 'rejected', '  Wrong plot  ');
  reset role;
  select approval_status, rejection_reason into a, r from public.sites where id = '51000000-0000-0000-0000-000000000003';
  perform test_assert(a = 'rejected' and r = 'Wrong plot', '[6.01] the site is rejected with the trimmed reason, got ' || coalesce(r, 'none'));

  perform test_as('b0000000-0000-0000-0000-00000000000b');
  perform test_assert(not can_record_on_site('51000000-0000-0000-0000-000000000003'), '[6.02] a rejected site takes no records either');
  reset role;

  perform test_as('c0000000-0000-0000-0000-00000000000c');
  select count(*) into n from public.sites where id = '51000000-0000-0000-0000-000000000003';
  perform test_assert(n = 1, '[6.03] the project manager still sees the rejected site, and can read why');
  begin perform review_site('51000000-0000-0000-0000-000000000003', 'approved'); s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '42501', '[6.04] the project manager cannot overturn the rejection, got ' || coalesce(s, 'no error'));
  reset role;

  -- A repeat keeps the first reason. Then the owner may approve: a new decision, reason cleared.
  perform test_as('a0000000-0000-0000-0000-00000000000a');
  perform review_site('51000000-0000-0000-0000-000000000003', 'rejected', 'Another reason');
  reset role;
  select rejection_reason into r from public.sites where id = '51000000-0000-0000-0000-000000000003';
  perform test_assert(r = 'Wrong plot', '[6.05] a repeated rejection keeps the first reason');

  perform test_as('a0000000-0000-0000-0000-00000000000a');
  perform review_site('51000000-0000-0000-0000-000000000003', 'approved');
  reset role;
  select approval_status, rejection_reason into a, r from public.sites where id = '51000000-0000-0000-0000-000000000003';
  perform test_assert(a = 'approved' and r is null, '[6.06] the owner can approve a rejected site, and the reason is cleared');
  select count(*) into n from public.audit_log
   where table_name = 'sites' and row_id = '51000000-0000-0000-0000-000000000003'
     and old_data ->> 'approval_status' = 'rejected' and not (old_data ? 'rejection_reason');
  perform test_assert(n >= 1, '[6.07] the audit log preserves rejection status and drops free text');
end $$;

-- ================================================================ 7. archived, and the table's own rules
do $$
declare s text; a text;
begin
  perform test_as('c0000000-0000-0000-0000-00000000000c');
  perform archive_site('51000000-0000-0000-0000-000000000004');
  reset role;
  perform test_as('a0000000-0000-0000-0000-00000000000a');
  begin perform review_site('51000000-0000-0000-0000-000000000004', 'approved'); s := null;
  exception when others then s := sqlstate; end;
  reset role;
  perform test_assert(s = '55000', '[7.01] an archived site cannot be decided, got ' || coalesce(s, 'no error'));

  -- The consistency constraint, as the superuser: the columns cannot say two things.
  begin update public.sites set approval_status = 'approved' where id = '51000000-0000-0000-0000-000000000004'; s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '23514', '[7.02] pending with no decision cannot be marked approved by hand, got ' || coalesce(s, 'no error'));
  begin update public.sites set approval_status = 'rejected', approved_at = now() where id = '51000000-0000-0000-0000-000000000004'; s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '23514', '[7.03] a rejection with no reason is refused by the table, got ' || coalesce(s, 'no error'));
  begin update public.sites set rejection_reason = 'x' where id = '51000000-0000-0000-0000-000000000001'; s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '23514', '[7.04] an approved site cannot hold a rejection reason, got ' || coalesce(s, 'no error'));
  begin update public.sites set approval_status = 'maybe' where id = '51000000-0000-0000-0000-000000000001'; s := null;
  exception when others then s := sqlstate; end;
  perform test_assert(s = '23514', '[7.05] only the three statuses are accepted, got ' || coalesce(s, 'no error'));
end $$;

rollback;
