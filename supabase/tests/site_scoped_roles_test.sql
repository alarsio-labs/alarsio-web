-- Identity & Access: a project manager and an accountant see only the sites they are
-- assigned to. ADR-061. The owner still sees every site of their organisation.
begin;

-- Fixture (as superuser). Org A: alice owner; carol PM on site 1; paul PM on site 2;
-- dave accountant on site 1; bob supervisor on site 1; nina PM with no assignment.
-- Org B: eve owner, with site B. Two workers, advances and cash entries on sites 1 and 2.
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@x'),
  ('b0000000-0000-0000-0000-00000000000b', 'bob@x'),
  ('c0000000-0000-0000-0000-00000000000c', 'carol@x'),
  ('c1000000-0000-0000-0000-00000000000c', 'paul@x'),
  ('d0000000-0000-0000-0000-00000000000d', 'dave@x'),
  ('e0000000-0000-0000-0000-00000000000e', 'eve@x'),
  ('12000000-0000-0000-0000-000000000012', 'nina@x');
insert into public.organizations (id, name, created_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Org A', 'a0000000-0000-0000-0000-00000000000a'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Org B', 'e0000000-0000-0000-0000-00000000000e');
insert into public.memberships (org_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', 'owner'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000c', 'project_manager'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-00000000000c', 'project_manager'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '12000000-0000-0000-0000-000000000012', 'project_manager'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'supervisor'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000d', 'accountant'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-00000000000e', 'owner');
insert into public.sites (id, org_id, name, address, latitude, longitude, created_by) values
  ('51000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Site 1', 'x', 19.0, 73.0, 'a0000000-0000-0000-0000-00000000000a'),
  ('51000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'Site 2', 'x', 19.1, 73.1, 'a0000000-0000-0000-0000-00000000000a'),
  ('51000000-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-000000000002', 'Site B', 'x', 18.0, 72.0, 'e0000000-0000-0000-0000-00000000000e');
-- Owner-created sites assign nobody: no trigger row for the three sites above.
insert into public.site_assignments (org_id, site_id, user_id, assigned_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000c', 'a0000000-0000-0000-0000-00000000000a'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-00000000000c', 'a0000000-0000-0000-0000-00000000000a'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000d', 'a0000000-0000-0000-0000-00000000000a'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-00000000000a');
insert into public.workers (id, org_id, code, full_name, trade, pay_type, created_by) values
  ('77000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'W-001', 'Ravi', 'mason', 'daily', 'a0000000-0000-0000-0000-00000000000a'),
  ('77000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'W-002', 'Sita', 'helper', 'daily', 'a0000000-0000-0000-0000-00000000000a');
insert into public.worker_advances (id, org_id, site_id, worker_id, paid_on, amount_paise, recorded_by) values
  ('ad000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', '77000000-0000-0000-0000-000000000001', current_date, 10000, 'a0000000-0000-0000-0000-00000000000a'),
  ('ad000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000002', '77000000-0000-0000-0000-000000000001', current_date, 20000, 'a0000000-0000-0000-0000-00000000000a');
insert into public.cash_entries (id, org_id, site_id, entry_date, category, amount_paise, recorded_by) values
  ('ca000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', current_date, 'other', 10000, 'a0000000-0000-0000-0000-00000000000a'),
  ('ca000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000002', current_date, 'other', 20000, 'a0000000-0000-0000-0000-00000000000a');
insert into public.wage_periods (id, org_id, period_type, start_date, end_date, created_by) values
  ('9e000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'week', date '2026-11-02', date '2026-11-08', 'a0000000-0000-0000-0000-00000000000a');

-- ============================================ 1. a project manager on another site
-- carol is assigned to site 1 only. Site 2 belongs to paul.

do $$
declare n int; s text;
begin
  perform test_as('c0000000-0000-0000-0000-00000000000c');

  select count(*) into n from public.sites where org_id = 'aaaaaaaa-0000-0000-0000-000000000001';
  perform test_assert(n = 1, '[1.01] a project manager reads only the assigned site, saw ' || n);
  perform test_assert(not has_site_access('51000000-0000-0000-0000-000000000002'), '[1.02] no access to an unassigned site');
  perform test_assert(not can_manage_site('51000000-0000-0000-0000-000000000002'), '[1.03] cannot manage an unassigned site');
  perform test_assert(not can_review_site('51000000-0000-0000-0000-000000000002'), '[1.04] cannot review an unassigned site');
  perform test_assert(can_manage_site('51000000-0000-0000-0000-000000000001') and can_review_site('51000000-0000-0000-0000-000000000001'),
    '[1.05] manages and reviews the assigned site');
  perform test_assert(can_manage_sites('aaaaaaaa-0000-0000-0000-000000000001'), '[1.06] the org-level predicate is unchanged');

  update public.sites set name = 'Edited' where id = '51000000-0000-0000-0000-000000000002';
  get diagnostics n = row_count;
  perform test_assert(n = 0, '[1.07] cannot edit an unassigned site, touched ' || n);
  update public.sites set name = 'Edited 1' where id = '51000000-0000-0000-0000-000000000001';
  get diagnostics n = row_count;
  perform test_assert(n = 1, '[1.08] can edit the assigned site, touched ' || n);

  s := null;
  begin perform archive_site('51000000-0000-0000-0000-000000000002');
  exception when others then s := sqlstate; end;
  perform test_assert(s = '42501', '[1.09] cannot archive an unassigned site, got ' || coalesce(s, 'no error'));

  s := null;
  begin
    insert into public.site_assignments (org_id, site_id, user_id)
    values ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-00000000000b');
  exception when others then s := sqlstate; end;
  perform test_assert(s = '42501', '[1.10] cannot assign someone to an unassigned site, got ' || coalesce(s, 'no error'));

  update public.site_assignments set unassigned_at = now()
   where site_id = '51000000-0000-0000-0000-000000000002';
  get diagnostics n = row_count;
  perform test_assert(n = 0, '[1.11] cannot close an assignment on an unassigned site, touched ' || n);

  s := null;
  begin
    insert into public.worker_site_assignments (org_id, worker_id, site_id)
    values ('aaaaaaaa-0000-0000-0000-000000000001', '77000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000002');
  exception when others then s := sqlstate; end;
  perform test_assert(s = '42501', '[1.12] cannot put a worker on an unassigned site, got ' || coalesce(s, 'no error'));

  s := null;
  begin
    insert into public.materials (org_id, site_id, name, unit)
    values ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000002', 'Cement', 'bag');
  exception when others then s := sqlstate; end;
  perform test_assert(s = '42501', '[1.13] cannot add a material to an unassigned site, got ' || coalesce(s, 'no error'));

  -- The same statements on the assigned site work, so the refusals come from the rule.
  s := null;
  begin
    insert into public.site_assignments (org_id, site_id, user_id)
    values ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-00000000000c');
    insert into public.worker_site_assignments (org_id, worker_id, site_id)
    values ('aaaaaaaa-0000-0000-0000-000000000001', '77000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001');
    insert into public.materials (org_id, site_id, name, unit)
    values ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'Cement', 'bag');
  exception when others then s := sqlstate; end;
  perform test_assert(s is null, '[1.14] the same writes on the assigned site work, got ' || coalesce(s, 'no error'));

  reset role;
end $$;

-- ====================================== 2. a project manager who creates a site
-- The insert asks for no row back: the assignment is written after the select policy looks.

do $$
declare n int; v_s3 uuid; v_s4 uuid;
begin
  perform test_as('c0000000-0000-0000-0000-00000000000c');
  insert into public.sites (org_id, name, address, latitude, longitude)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'Site 3', 'x', 19.2, 73.2);
  reset role;
  select id into v_s3 from public.sites where name = 'Site 3';

  perform test_as('c0000000-0000-0000-0000-00000000000c');
  perform test_assert(has_site_access(v_s3), '[2.01] the creator can open the new site');
  perform test_assert(can_manage_site(v_s3), '[2.02] the creator manages the new site');
  reset role;

  select count(*) into n from public.site_assignments
   where site_id = v_s3 and user_id = 'c0000000-0000-0000-0000-00000000000c' and unassigned_at is null;
  perform test_assert(n = 1, '[2.03] one open assignment for the creator, found ' || n);

  -- An owner who creates a site assigns nobody.
  perform test_as('a0000000-0000-0000-0000-00000000000a');
  insert into public.sites (org_id, name, address, latitude, longitude)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'Site 4', 'x', 19.3, 73.3);
  reset role;
  select id into v_s4 from public.sites where name = 'Site 4';
  select count(*) into n from public.site_assignments where site_id = v_s4;
  perform test_assert(n = 0, '[2.04] an owner-created site has no assignments, found ' || n);

  -- Other project managers do not see it.
  perform test_as('c1000000-0000-0000-0000-00000000000c');
  perform test_assert(not has_site_access(v_s3), '[2.05] another project manager cannot open it');
  reset role;
end $$;

-- ================================================================== 3. accountant
-- dave is assigned to site 1 only. Advances and cash follow the site; wage periods,
-- workers and the wage run stay organisation-wide.

do $$
declare n int; s text;
begin
  perform test_as('d0000000-0000-0000-0000-00000000000d');

  select count(*) into n from public.worker_advances;
  perform test_assert(n = 1, '[3.01] an accountant reads advances of the assigned site only, saw ' || n);
  select count(*) into n from public.worker_advance_lines;
  perform test_assert(n = 1, '[3.02] worker_advance_lines follows, saw ' || n);
  select count(*) into n from public.cash_entries;
  perform test_assert(n = 1, '[3.03] an accountant reads cash of the assigned site only, saw ' || n);

  select count(*) into n from public.wage_periods;
  perform test_assert(n = 1, '[3.04] wage periods stay organisation-wide, saw ' || n);
  select count(*) into n from public.workers;
  perform test_assert(n = 2, '[3.05] workers stay organisation-wide, saw ' || n);
  perform test_assert(can_view_wages('aaaaaaaa-0000-0000-0000-000000000001'), '[3.06] still reads wages');

  s := null;
  begin perform apply_cash_entry(gen_random_uuid(), '51000000-0000-0000-0000-000000000002', current_date, 'other', 500);
  exception when others then s := sqlstate; end;
  perform test_assert(s = '42501', '[3.07] cannot record cash at an unassigned site, got ' || coalesce(s, 'no error'));

  s := null;
  begin perform apply_cash_entry(gen_random_uuid(), '51000000-0000-0000-0000-000000000001', current_date, 'other', 500);
  exception when others then s := sqlstate; end;
  perform test_assert(s is null, '[3.08] can record cash at the assigned site, got ' || coalesce(s, 'no error'));
  reset role;

  -- The wage run still counts every site, whatever the accountant is assigned to.
  perform test_as('d0000000-0000-0000-0000-00000000000d');
  s := null;
  begin perform calculate_wage_period('9e000000-0000-0000-0000-000000000001');
  exception when others then s := sqlstate; end;
  perform test_assert(s is null, '[3.09] the wage run still works for an accountant, got ' || coalesce(s, 'no error'));
  reset role;

  -- The owner reads everything.
  perform test_as('a0000000-0000-0000-0000-00000000000a');
  select count(*) into n from public.worker_advances;
  perform test_assert(n = 2, '[3.10] the owner reads every advance, saw ' || n);
  select count(*) into n from public.cash_entries;
  perform test_assert(n >= 2, '[3.11] the owner reads every cash entry, saw ' || n);
  reset role;
end $$;

-- ========================================================================= 4. owner
-- Unchanged: every site of the organisation, on every predicate.

do $$
declare n int;
begin
  perform test_as('a0000000-0000-0000-0000-00000000000a');
  select count(*) into n from public.sites where org_id = 'aaaaaaaa-0000-0000-0000-000000000001';
  perform test_assert(n = 4, '[4.01] the owner reads all four sites, saw ' || n);
  perform test_assert(can_manage_site('51000000-0000-0000-0000-000000000002') and can_review_site('51000000-0000-0000-0000-000000000002'),
    '[4.02] the owner manages and reviews every site');
  update public.sites set name = 'Owner edit' where id = '51000000-0000-0000-0000-000000000002';
  get diagnostics n = row_count;
  perform test_assert(n = 1, '[4.03] the owner edits any site, touched ' || n);
  perform archive_site('51000000-0000-0000-0000-000000000002');
  perform test_assert((select status from public.sites where id = '51000000-0000-0000-0000-000000000002') = 'archived',
    '[4.04] the owner archives any site');
  reset role;
end $$;

-- ================================================================ 5. no cross-org leak

do $$
declare n int;
begin
  perform test_as('a0000000-0000-0000-0000-00000000000a');
  perform test_assert(not has_site_access('51000000-0000-0000-0000-0000000000b1') and not can_manage_site('51000000-0000-0000-0000-0000000000b1'),
    '[5.01] an owner has no access to another organisation''s site');
  reset role;
  perform test_as('c0000000-0000-0000-0000-00000000000c');
  perform test_assert(not can_manage_site('51000000-0000-0000-0000-0000000000b1') and not can_review_site('51000000-0000-0000-0000-0000000000b1'),
    '[5.02] a project manager has no access to another organisation''s site');
  reset role;
  perform test_as('e0000000-0000-0000-0000-00000000000e');
  select count(*) into n from public.sites where org_id = 'aaaaaaaa-0000-0000-0000-000000000001';
  perform test_assert(n = 0, '[5.03] another organisation''s owner sees none of org A, saw ' || n);
  reset role;
end $$;

-- ===================================================================== 6. the backfill
-- The migration's first statement, run on today's fixture: nina has no assignment. Everyone
-- in the two roles ends up on every site that is not archived, and nobody twice.

insert into public.site_assignments (org_id, site_id, user_id, assigned_by)
select s.org_id, s.id, m.user_id, s.created_by
  from public.sites s
  join public.memberships m on m.org_id = s.org_id
 where m.role in ('project_manager', 'accountant')
   and s.status <> 'archived'
   and not exists (
     select 1 from public.site_assignments a
      where a.site_id = s.id and a.user_id = m.user_id and a.unassigned_at is null
   );

do $$
declare n int;
begin
  perform test_as('12000000-0000-0000-0000-000000000012');
  select count(*) into n from public.sites where org_id = 'aaaaaaaa-0000-0000-0000-000000000001';
  perform test_assert(n = 3, '[6.01] the backfill gives nina every site that is not archived, saw ' || n);
  perform test_assert(not has_site_access('51000000-0000-0000-0000-000000000002'), '[6.02] and not the archived one');
  reset role;

  select count(*) into n from (
    select site_id, user_id from public.site_assignments where unassigned_at is null
     group by 1, 2 having count(*) > 1) d;
  perform test_assert(n = 0, '[6.03] no open assignment is doubled, found ' || n);
end $$;

-- ============================================== 7. a project manager removes themselves
-- Allowed (ADR-061 P2a). They then lose the site, and cannot add themselves back.

do $$
declare n int; s text;
begin
  perform test_as('12000000-0000-0000-0000-000000000012');
  perform test_assert(can_manage_site('51000000-0000-0000-0000-000000000001'), '[7.01] nina manages site 1 before leaving it');
  update public.site_assignments set unassigned_at = now()
   where site_id = '51000000-0000-0000-0000-000000000001' and user_id = '12000000-0000-0000-0000-000000000012' and unassigned_at is null;
  get diagnostics n = row_count;
  perform test_assert(n = 1, '[7.02] a project manager can remove themselves from a site, touched ' || n);
  perform test_assert(not has_site_access('51000000-0000-0000-0000-000000000001'), '[7.03] and then has no access to it');

  s := null;
  begin
    insert into public.site_assignments (org_id, site_id, user_id, assigned_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', '12000000-0000-0000-0000-000000000012', '12000000-0000-0000-0000-000000000012');
  exception when others then s := sqlstate; end;
  perform test_assert(s = '42501', '[7.04] and cannot add themselves back, got ' || coalesce(s, 'no error'));
  reset role;
end $$;

rollback;
