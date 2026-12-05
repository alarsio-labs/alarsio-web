-- Identity & Access: delete_my_account() (ADR-066). Positive and negative.
begin;

-- Org A: alice and carol owners, bob supervisor, dave accountant, pat project manager.
-- Org B: eve is the sole owner. gina belongs to nothing and is used for the rate limit.
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@x.in'),
  ('b0000000-0000-0000-0000-00000000000b', 'bob@x.in'),
  ('c0000000-0000-0000-0000-00000000000c', 'carol@x.in'),
  ('d0000000-0000-0000-0000-00000000000d', 'dave@x.in'),
  ('e0000000-0000-0000-0000-00000000000e', 'eve@x.in'),
  ('90000000-0000-0000-0000-000000000009', 'pat@x.in'),
  ('a1000000-0000-0000-0000-0000000000a1', 'gina@x.in');
insert into public.profiles (id, full_name, phone) values
  ('a0000000-0000-0000-0000-00000000000a', 'Alice', '+91 98765 43210'),
  ('b0000000-0000-0000-0000-00000000000b', 'Bob', null),
  ('c0000000-0000-0000-0000-00000000000c', 'Carol', null),
  ('e0000000-0000-0000-0000-00000000000e', 'Eve', null),
  ('a1000000-0000-0000-0000-0000000000a1', 'Gina', null);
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
-- bob: an open assignment on S1 and a closed one on S2.
insert into public.site_assignments (org_id, site_id, user_id, assigned_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001',
   'b0000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-00000000000a');
insert into public.site_assignments (org_id, site_id, user_id, assigned_by, unassigned_at, unassigned_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000002',
   'b0000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-00000000000a',
   now(), 'c0000000-0000-0000-0000-00000000000c');
-- An open invite to pat's email, and one to someone else.
insert into public.invites (org_id, email, role, token_hash, expires_at, created_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'pat@x.in', 'supervisor', decode(repeat('11', 32), 'hex'), now() + interval '7 days', 'a0000000-0000-0000-0000-00000000000a'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'other@x.in', 'supervisor', decode(repeat('22', 32), 'hex'), now() + interval '7 days', 'a0000000-0000-0000-0000-00000000000a');

-- ------------------------------------------------------------- structure
do $$ begin
  perform test_assert(
    (select prosecdef and proconfig @> array['search_path=public'] and pronargs = 0
       from pg_proc where proname = 'delete_my_account' and pronamespace = 'public'::regnamespace),
    'delete_my_account is SECURITY DEFINER, pinned search_path, no arguments');
end $$;

-- anon is refused; no signed-in user is 28000.
do $$
declare denied boolean := false;
begin
  perform test_as_anon();
  begin perform public.delete_my_account();
  exception when insufficient_privilege then denied := true; end;
  perform test_assert(denied, 'anon cannot call delete_my_account');
  reset role;
  perform test_as(null);
  begin perform public.delete_my_account();
  exception when sqlstate '28000' then denied := false; end;
  perform test_assert(not denied, 'no signed-in user gives 28000');
  reset role;
end $$;

-- A sole owner is refused (PT422) and nothing is half done.
do $$
declare refused boolean := false;
begin
  perform test_as('e0000000-0000-0000-0000-00000000000e');
  begin perform public.delete_my_account();
  exception when sqlstate 'PT422' then refused := true; end;
  reset role;
  perform test_assert(refused, 'a sole owner is refused');
  perform test_assert(exists (select 1 from public.memberships where user_id = 'e0000000-0000-0000-0000-00000000000e'), 'eve is still a member');
  perform test_assert((select full_name from public.profiles where id = 'e0000000-0000-0000-0000-00000000000e') = 'Eve', 'eve keeps her name');
  perform test_assert((select banned_until is null and email = 'eve@x.in' from auth.users where id = 'e0000000-0000-0000-0000-00000000000e'), 'eve can still sign in');
end $$;

-- One of two owners leaves. The other stays owner. Name and phone cleared, sign-in blocked.
do $$
declare before_audit int; after_audit int;
begin
  select count(*) into before_audit from public.audit_log where actor_id = 'a0000000-0000-0000-0000-00000000000a';
  perform test_as('a0000000-0000-0000-0000-00000000000a');
  perform public.delete_my_account();
  reset role;
  perform test_assert(not exists (select 1 from public.memberships where user_id = 'a0000000-0000-0000-0000-00000000000a'), 'alice has no membership');
  perform test_assert(exists (select 1 from public.memberships where user_id = 'c0000000-0000-0000-0000-00000000000c' and role = 'owner'), 'carol is still owner');
  perform test_assert(
    (select full_name = 'Deleted user' and phone is null from public.profiles where id = 'a0000000-0000-0000-0000-00000000000a'),
    'alice name and phone are cleared');
  perform test_assert(
    (select banned_until is not null and email = 'deleted-a0000000-0000-0000-0000-00000000000a@deleted.invalid'
       from auth.users where id = 'a0000000-0000-0000-0000-00000000000a'),
    'alice email is scrambled and sign-in is blocked');
  -- Records and the audit trail stay.
  perform test_assert(exists (select 1 from public.sites where created_by = 'a0000000-0000-0000-0000-00000000000a'), 'her sites stay');
  select count(*) into after_audit from public.audit_log where actor_id = 'a0000000-0000-0000-0000-00000000000a';
  perform test_assert(after_audit >= before_audit and after_audit > 0, 'her audit rows stay');
end $$;

-- The second call, once blocked, is 28000, and nothing else changes.
do $$
declare refused boolean := false;
begin
  perform test_as('a0000000-0000-0000-0000-00000000000a');
  begin perform public.delete_my_account();
  exception when sqlstate '28000' then refused := true; end;
  reset role;
  perform test_assert(refused, 'a blocked account cannot call again');
end $$;

-- A supervisor with an open assignment: it closes, the closed one is kept.
do $$ begin
  perform test_as('b0000000-0000-0000-0000-00000000000b');
  perform public.delete_my_account();
  reset role;
  perform test_assert(
    (select count(*) from public.site_assignments where user_id = 'b0000000-0000-0000-0000-00000000000b') = 2
    and not exists (select 1 from public.site_assignments where user_id = 'b0000000-0000-0000-0000-00000000000b' and unassigned_at is null),
    'bob''s assignments are closed and both rows stay');
end $$;

-- An accountant leaves too, and a project manager's open invite to their own email is revoked.
do $$ begin
  perform test_as('90000000-0000-0000-0000-000000000009');
  perform public.delete_my_account();
  reset role;
  perform test_assert(
    (select revoked_at is not null from public.invites where email = 'pat@x.in'),
    'the open invite to pat is revoked');
  perform test_assert(
    (select revoked_at is null from public.invites where email = 'other@x.in'),
    'an invite to someone else is not touched');
  perform test_as('d0000000-0000-0000-0000-00000000000d');
  perform public.delete_my_account();
  reset role;
  perform test_assert(not exists (select 1 from public.memberships where user_id = 'd0000000-0000-0000-0000-00000000000d'), 'dave has no membership');
end $$;

-- Another user's rows are never touched.
do $$ begin
  perform test_assert(exists (select 1 from public.memberships where user_id = 'c0000000-0000-0000-0000-00000000000c'), 'carol is untouched');
  perform test_assert((select full_name from public.profiles where id = 'c0000000-0000-0000-0000-00000000000c') = 'Carol', 'carol keeps her name');
end $$;

-- Rate limit: three calls an hour; the fourth is PT429 and changes nothing.
do $$
declare limited boolean := false;
begin
  insert into public.rate_limit_counters (user_id, key, hits, window_ends_at)
  values ('a1000000-0000-0000-0000-0000000000a1', 'delete_account', 3, now() + interval '1 hour');
  perform test_as('a1000000-0000-0000-0000-0000000000a1');
  begin perform public.delete_my_account();
  exception when sqlstate 'PT429' then limited := true; end;
  reset role;
  perform test_assert(limited, 'the fourth call in an hour is refused');
  perform test_assert((select full_name from public.profiles where id = 'a1000000-0000-0000-0000-0000000000a1') = 'Gina', 'gina is unchanged');
  perform test_assert((select banned_until is null from auth.users where id = 'a1000000-0000-0000-0000-0000000000a1'), 'gina can still sign in');
end $$;

rollback;
