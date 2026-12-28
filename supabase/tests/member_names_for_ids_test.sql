-- Identity & Access: member_names_for_ids(). Issue #468, ADR-093.
begin;

-- Org A: alice owner, carol PM, bob supervisor on a site, sam supervisor with no site,
-- dave accountant. Org B: eve owner.
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@secret.in'),
  ('b0000000-0000-0000-0000-00000000000b', 'bob@secret.in'),
  ('c0000000-0000-0000-0000-00000000000c', 'carol@secret.in'),
  ('d0000000-0000-0000-0000-00000000000d', 'dave@secret.in'),
  ('e0000000-0000-0000-0000-00000000000e', 'eve@secret.in'),
  ('50000000-0000-0000-0000-000000000005', 'sam@secret.in');
insert into public.organizations (id, name, created_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Org A', 'a0000000-0000-0000-0000-00000000000a'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Org B', 'e0000000-0000-0000-0000-00000000000e');
insert into public.memberships (org_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', 'owner'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000c', 'project_manager'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'supervisor'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000005', 'supervisor'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000d', 'accountant'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-00000000000e', 'owner');
insert into public.profiles (id, full_name) values
  ('a0000000-0000-0000-0000-00000000000a', 'Alice'),
  ('b0000000-0000-0000-0000-00000000000b', 'Bob'),
  ('e0000000-0000-0000-0000-00000000000e', 'Eve');
insert into public.sites (id, org_id, name, address, latitude, longitude, created_by) values
  ('51000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Rohini', 'x', 28.7, 77.1,
   'a0000000-0000-0000-0000-00000000000a');
insert into public.site_assignments (org_id, site_id, user_id, assigned_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001',
   'b0000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-00000000000a');

do $$
declare
  u uuid; s text; n int;
  org uuid := 'aaaaaaaa-0000-0000-0000-000000000001';
  ids uuid[] := array['a0000000-0000-0000-0000-00000000000a', 'd0000000-0000-0000-0000-00000000000d',
                      'e0000000-0000-0000-0000-00000000000e']::uuid[];
begin
  -- owner, accountant and the site's supervisor read names of members only.
  foreach u in array array['a0000000-0000-0000-0000-00000000000a', 'd0000000-0000-0000-0000-00000000000d',
                           'b0000000-0000-0000-0000-00000000000b']::uuid[] loop
    perform test_as(u);
    select count(*) into n from member_names_for_ids(org, ids);
    perform test_assert(n = 2, 'two members asked for, another org''s user left out: ' || u);
    perform test_assert(
      (select full_name from member_names_for_ids(org, ids) t where t.user_id = 'a0000000-0000-0000-0000-00000000000a') = 'Alice',
      'the name comes from profiles');
    perform test_assert(
      (select full_name is null from member_names_for_ids(org, ids) t where t.user_id = 'd0000000-0000-0000-0000-00000000000d'),
      'a member with no profile row has a null name');
    reset role;
  end loop;

  perform test_assert(
    (select proargnames from pg_proc where oid = 'public.member_names_for_ids(uuid,uuid[])'::regprocedure)
      = array['p_org_id', 'p_user_ids', 'user_id', 'full_name'],
    'returns only the id and the name');

  -- project manager, a supervisor with no site and another org's owner are refused.
  foreach u in array array['c0000000-0000-0000-0000-00000000000c', '50000000-0000-0000-0000-000000000005',
                           'e0000000-0000-0000-0000-00000000000e']::uuid[] loop
    s := null;
    perform test_as(u);
    begin perform * from member_names_for_ids(org, ids);
    exception when others then s := sqlstate; end;
    reset role;
    perform test_assert(s = '42501', 'not permitted for ' || u || ', got ' || coalesce(s, 'no error'));
  end loop;
end $$;

rollback;
