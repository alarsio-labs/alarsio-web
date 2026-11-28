-- Identity & Access: remove_member() and what removal does to site assignments. ADR-060.
-- Positive and negative.
begin;

-- Org A: alice and carol owners, bob supervisor, dave accountant, pat project manager.
-- Org B: eve owner. frank belongs to nothing.
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@x.in'),
  ('b0000000-0000-0000-0000-00000000000b', 'bob@x.in'),
  ('c0000000-0000-0000-0000-00000000000c', 'carol@x.in'),
  ('d0000000-0000-0000-0000-00000000000d', 'dave@x.in'),
  ('e0000000-0000-0000-0000-00000000000e', 'eve@x.in'),
  ('f0000000-0000-0000-0000-00000000000f', 'frank@x.in'),
  ('90000000-0000-0000-0000-000000000009', 'pat@x.in');
insert into public.organizations (id, name, created_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Org A', 'a0000000-0000-0000-0000-00000000000a'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Org B', 'e0000000-0000-0000-0000-00000000000e');
insert into public.memberships (org_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', 'owner'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000c', 'owner'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'supervisor'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000d', 'accountant'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000009', 'project_manager'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-00000000000e', 'owner');
insert into public.sites (id, org_id, name, address, latitude, longitude, status, created_by) values
  ('51000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'S1', 'Pune',   18.5204, 73.8567, 'active', 'a0000000-0000-0000-0000-00000000000a'),
  ('51000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'S2', 'Nagpur', 21.1458, 79.0882, 'active', 'a0000000-0000-0000-0000-00000000000a');
-- bob: an open assignment on S1, and a closed one on S2 (closed by carol).
insert into public.site_assignments (org_id, site_id, user_id, assigned_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001',
   'b0000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-00000000000a');
insert into public.site_assignments (org_id, site_id, user_id, assigned_by, unassigned_at, unassigned_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000002',
   'b0000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-00000000000a',
   now(), 'c0000000-0000-0000-0000-00000000000c');

-- ------------------------------------------------------------- structure
do $$ begin
  perform test_assert(
    (select prosecdef and proconfig @> array['search_path=public'] from pg_proc
      where oid = 'public.remove_member(uuid, uuid)'::regprocedure),
    'remove_member is security definer with search_path = public');
  perform test_assert(not exists (select 1 from pg_constraint where conname = 'site_assignments_member_fk'),
    'assignments no longer point at memberships');
  perform test_assert(exists (select 1 from pg_constraint where conname = 'site_assignments_user_fk'),
    'assignments still point at the user');
  perform test_assert(not has_table_privilege('authenticated', 'public.memberships', 'delete'),
    'clients have no delete grant on memberships');
end $$;

-- --------------------------------------------------------------- refusals
do $$
declare s text; u uuid; n int;
begin
  -- PM, supervisor, accountant and another org's owner cannot remove anyone.
  foreach u in array array['90000000-0000-0000-0000-000000000009', 'b0000000-0000-0000-0000-00000000000b',
                           'd0000000-0000-0000-0000-00000000000d', 'e0000000-0000-0000-0000-00000000000e']::uuid[] loop
    s := null;
    perform test_as(u);
    begin perform remove_member('aaaaaaaa-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000d');
    exception when others then s := sqlstate; end;
    reset role;
    perform test_assert(s = '42501', 'non-owner cannot remove: ' || u || ' got ' || coalesce(s, 'no error'));
  end loop;
  perform test_assert((select count(*) from public.memberships where org_id = 'aaaaaaaa-0000-0000-0000-000000000001') = 5,
    'no refused call removed anyone');

  -- a direct delete by a client is refused: there is no grant.
  perform test_as('a0000000-0000-0000-0000-00000000000a');
  s := null;
  begin delete from public.memberships where user_id = 'd0000000-0000-0000-0000-00000000000d';
  exception when insufficient_privilege then s := 'denied'; end;
  reset role;
  perform test_assert(s = 'denied', 'an owner cannot delete a membership directly');

  -- yourself, a person who is not a member, a missing id, an unknown org, anon.
  perform test_as('a0000000-0000-0000-0000-00000000000a');
  s := null;
  begin perform remove_member('aaaaaaaa-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a');
  exception when others then s := sqlstate; end;
  perform test_assert(s = '22023', 'an owner cannot remove themselves, got ' || coalesce(s, 'no error'));
  s := null;
  begin perform remove_member('aaaaaaaa-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-00000000000f');
  exception when others then s := sqlstate; end;
  perform test_assert(s = '22023', 'a non-member is refused, got ' || coalesce(s, 'no error'));
  s := null;
  begin perform remove_member('aaaaaaaa-0000-0000-0000-000000000001', null);
  exception when others then s := sqlstate; end;
  perform test_assert(s = '22023', 'a missing id is refused, got ' || coalesce(s, 'no error'));
  s := null;
  begin perform remove_member('bbbbbbbb-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-00000000000e');
  exception when others then s := sqlstate; end;
  perform test_assert(s = '42501', 'an owner of A cannot touch org B, got ' || coalesce(s, 'no error'));
  reset role;

  perform test_as_anon();
  s := null;
  begin perform remove_member('aaaaaaaa-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b');
  exception when insufficient_privilege then s := 'denied'; end;
  reset role;
  perform test_assert(s = 'denied', 'anon cannot call remove_member');

  -- the only owner of Org B cannot be deleted by any route (the guard, ADR-059).
  s := null;
  begin delete from public.memberships where user_id = 'e0000000-0000-0000-0000-00000000000e';
  exception when others then s := sqlstate; end;
  perform test_assert(s = 'PT422', 'the only owner cannot be deleted, got ' || coalesce(s, 'no error'));
end $$;

-- ---------------------------------------------- removing a member with sites
do $$
declare n int; closer uuid; r record;
begin
  perform test_as('b0000000-0000-0000-0000-00000000000b');
  perform test_assert(has_site_access('51000000-0000-0000-0000-000000000001'), 'before removal bob can see S1');
  reset role;

  perform test_as('a0000000-0000-0000-0000-00000000000a');
  perform remove_member('aaaaaaaa-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b');
  reset role;

  perform test_assert(not exists (select 1 from public.memberships where user_id = 'b0000000-0000-0000-0000-00000000000b'
                                    and org_id = 'aaaaaaaa-0000-0000-0000-000000000001'),
    'bob is no longer a member (no foreign key stopped it)');
  perform test_assert(exists (select 1 from public.site_assignments
                               where user_id = 'b0000000-0000-0000-0000-00000000000b'
                                 and site_id = '51000000-0000-0000-0000-000000000001'
                                 and unassigned_at is not null
                                 and unassigned_by = 'a0000000-0000-0000-0000-00000000000a'),
    'the open assignment was closed, stamped with the owner who removed bob');
  perform test_assert(exists (select 1 from public.site_assignments
                               where site_id = '51000000-0000-0000-0000-000000000002'
                                 and unassigned_by = 'c0000000-0000-0000-0000-00000000000c'),
    'the closed assignment was left as it was');
  perform test_assert((select count(*) from public.site_assignments where user_id = 'b0000000-0000-0000-0000-00000000000b') = 2,
    'no assignment row was deleted');
  perform test_assert(exists (select 1 from audit_log where table_name = 'memberships' and operation = 'DELETE'
                               and actor_id = 'a0000000-0000-0000-0000-00000000000a'
                               and old_data ->> 'role' = 'supervisor'),
    'the removal is audited with the owner as actor and the old role');

  -- access is gone at once.
  perform test_as('b0000000-0000-0000-0000-00000000000b');
  perform test_assert(not is_org_member('aaaaaaaa-0000-0000-0000-000000000001'), 'bob is not a member');
  perform test_assert(not has_site_access('51000000-0000-0000-0000-000000000001'), 'bob cannot see S1');
  perform test_assert((select count(*) from public.sites) = 0, 'bob reads no site');
  reset role;
end $$;

-- ------------------------------------------------- removing another owner
do $$
declare s text;
begin
  perform test_as('a0000000-0000-0000-0000-00000000000a');
  perform remove_member('aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000c');
  s := null;
  begin perform remove_member('aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000c');
  exception when others then s := sqlstate; end;
  reset role;
  perform test_assert(not exists (select 1 from public.memberships where user_id = 'c0000000-0000-0000-0000-00000000000c'
                                    and org_id = 'aaaaaaaa-0000-0000-0000-000000000001'),
    'one owner removed the other');
  perform test_assert(s = '22023', 'removing the same person twice is refused, got ' || coalesce(s, 'no error'));
  perform test_assert((select count(*) from public.memberships
                        where org_id = 'aaaaaaaa-0000-0000-0000-000000000001' and role = 'owner') = 1,
    'alice is still an owner');
end $$;

-- --------------------------------------------------------- coming back
do $$
declare tok text; r uuid; s text;
begin
  -- assigning someone who is not a member is still refused, with the same code as before.
  perform test_as('a0000000-0000-0000-0000-00000000000a');
  begin
    insert into public.site_assignments (org_id, site_id, user_id)
    values ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-00000000000f');
  exception when others then s := sqlstate; end;
  perform test_assert(s = '23503', 'a non-member cannot be assigned, got ' || coalesce(s, 'no error'));
  s := null;
  begin
    insert into public.site_assignments (org_id, site_id, user_id)
    values ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b');
  exception when others then s := sqlstate; end;
  perform test_assert(s = '23503', 'a removed member cannot be assigned, got ' || coalesce(s, 'no error'));

  -- bob is invited again and accepts.
  tok := create_invite('aaaaaaaa-0000-0000-0000-000000000001', 'bob@x.in', 'supervisor');
  reset role;
  perform test_as('b0000000-0000-0000-0000-00000000000b');
  r := accept_invite(tok);
  perform test_assert(r = 'aaaaaaaa-0000-0000-0000-000000000001', 'bob can join again');
  perform test_assert(is_org_member('aaaaaaaa-0000-0000-0000-000000000001'), 'bob is a member again');
  perform test_assert(not has_site_access('51000000-0000-0000-0000-000000000001'),
    'the old assignment did not come back: S1 stays closed to bob');
  reset role;

  -- and can be assigned afresh.
  perform test_as('a0000000-0000-0000-0000-00000000000a');
  insert into public.site_assignments (org_id, site_id, user_id)
  values ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b');
  reset role;
  perform test_as('b0000000-0000-0000-0000-00000000000b');
  perform test_assert(has_site_access('51000000-0000-0000-0000-000000000001'), 'a new assignment gives access again');
  reset role;
end $$;

rollback;
