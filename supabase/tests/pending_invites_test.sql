-- #463: why a person cannot be assigned to a site. org_pending_invites() for those who have not
-- joined, and the answers site_assignments gives for everyone else.
begin;

-- Org A: owner a01, project manager a02, supervisor a03, accountant a04. c01 has no membership.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000a01', 'owner-a@test.local'),
  ('00000000-0000-0000-0000-000000000a02', 'pm-a@test.local'),
  ('00000000-0000-0000-0000-000000000a03', 'sup-a@test.local'),
  ('00000000-0000-0000-0000-000000000a04', 'acct-a@test.local'),
  ('00000000-0000-0000-0000-000000000b01', 'owner-b@test.local'),
  ('00000000-0000-0000-0000-000000000c01', 'outsider@test.local');

insert into public.organizations (id, name, created_by) values
  ('10000000-0000-0000-0000-00000000000a', 'Org A', '00000000-0000-0000-0000-000000000a01'),
  ('10000000-0000-0000-0000-00000000000b', 'Org B', '00000000-0000-0000-0000-000000000b01');

insert into public.memberships (org_id, user_id, role) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000a01', 'owner'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000a02', 'project_manager'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000a03', 'supervisor'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000a04', 'accountant'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000b01', 'owner');

insert into public.sites (id, org_id, name, address, latitude, longitude, status, created_by) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-00000000000a', 'Open', 'Pune', 18.5, 73.8, 'active', '00000000-0000-0000-0000-000000000a01'),
  ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-00000000000a', 'Waiting', 'Pune', 18.6, 73.9, 'active', '00000000-0000-0000-0000-000000000a02'),
  ('20000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-00000000000a', 'Closed', 'Pune', 18.7, 73.7, 'active', '00000000-0000-0000-0000-000000000a01');

update public.sites set status = 'archived', archived_at = now(), archived_by = created_by
 where id = '20000000-0000-0000-0000-0000000000a3';

-- A project manager assigns only on a site they are on (ADR-061). A trigger put them on 'Waiting'.
insert into public.site_assignments (org_id, site_id, user_id, assigned_by) values
  ('10000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000a02', '00000000-0000-0000-0000-000000000a01');

-- new@ has an old expired invite and a live one; late@ only an expired one.
insert into public.invites (org_id, email, role, token_hash, expires_at, created_by, created_at, accepted_at, accepted_by, revoked_at, revoked_by) values
  ('10000000-0000-0000-0000-00000000000a', 'new@test.local', 'supervisor', sha256('1'), now() - interval '1 day', '00000000-0000-0000-0000-000000000a01', now() - interval '4 days', null, null, null, null),
  ('10000000-0000-0000-0000-00000000000a', 'new@test.local', 'supervisor', sha256('2'), now() + interval '1 day', '00000000-0000-0000-0000-000000000a01', now() - interval '2 days', null, null, null, null),
  ('10000000-0000-0000-0000-00000000000a', 'late@test.local', 'accountant', sha256('3'), now() - interval '1 day', '00000000-0000-0000-0000-000000000a01', now() - interval '4 days', null, null, null, null),
  ('10000000-0000-0000-0000-00000000000a', 'gone@test.local', 'supervisor', sha256('4'), now() + interval '1 day', '00000000-0000-0000-0000-000000000a01', now() - interval '1 day', null, null, now(), '00000000-0000-0000-0000-000000000a01'),
  ('10000000-0000-0000-0000-00000000000a', 'sup-a@test.local', 'supervisor', sha256('5'), now() - interval '1 day', '00000000-0000-0000-0000-000000000a01', now() - interval '4 days', null, null, null, null),
  ('10000000-0000-0000-0000-00000000000a', 'boss@test.local', 'owner', sha256('6'), now() + interval '1 day', '00000000-0000-0000-0000-000000000a01', now(), null, null, null, null),
  ('10000000-0000-0000-0000-00000000000b', 'other@test.local', 'supervisor', sha256('7'), now() + interval '1 day', '00000000-0000-0000-0000-000000000b01', now(), null, null, null, null);

-- ======================================================= 1. who sees them

do $$
declare
  u uuid;
  seen text;
  n int;
begin
  foreach u in array array[
    '00000000-0000-0000-0000-000000000a01'::uuid,
    '00000000-0000-0000-0000-000000000a02'::uuid
  ] loop
    perform test_as(u);
    select string_agg(email || ':' || role || ':' || expired, ' ' order by email) into seen
      from public.org_pending_invites('10000000-0000-0000-0000-00000000000a');
    perform test_assert(seen = 'late@test.local:accountant:true new@test.local:supervisor:false',
      '[1.01] ' || u || ' sees the newest open invite of each non-member, saw ' || coalesce(seen, 'nothing'));
    reset role;
  end loop;

  foreach u in array array[
    '00000000-0000-0000-0000-000000000a03'::uuid,
    '00000000-0000-0000-0000-000000000a04'::uuid,
    '00000000-0000-0000-0000-000000000b01'::uuid
  ] loop
    perform test_as(u);
    select count(*) into n from public.org_pending_invites('10000000-0000-0000-0000-00000000000a');
    perform test_assert(n = 0, '[1.02] ' || u || ' sees no invite of org A, saw ' || n);
    reset role;
  end loop;
end $$;

do $$
declare s text;
begin
  perform test_as_anon();
  begin
    perform * from public.org_pending_invites('10000000-0000-0000-0000-00000000000a');
  exception when others then s := sqlstate; end;
  perform test_assert(s = '42501', '[1.03] anon cannot ask, got ' || coalesce(s, 'no error'));
  reset role;
end $$;

-- ============================================= 2. the answers to assigning

do $$
declare
  c record;
  s text;
begin
  perform test_as('00000000-0000-0000-0000-000000000a02');
  for c in
    select * from (values
      ('2.01', 'the happy path', 'a1', 'a03', null),
      ('2.02', 'already assigned', 'a1', 'a03', '23505'),
      ('2.03', 'not joined yet', 'a1', 'c01', '23503'),
      ('2.04', 'an accountant can be assigned', 'a1', 'a04', null),
      ('2.05', 'a site waiting for approval can be staffed', 'a2', 'a03', null),
      ('2.06', 'archived site', 'a3', 'a03', '55000')
    ) as t(id, label, site, who, expected)
  loop
    s := null;
    begin
      insert into public.site_assignments (org_id, site_id, user_id)
      values ('10000000-0000-0000-0000-00000000000a',
              ('20000000-0000-0000-0000-0000000000' || c.site)::uuid,
              ('00000000-0000-0000-0000-000000000' || c.who)::uuid);
    exception when others then s := sqlstate; end;
    perform test_assert(s is not distinct from c.expected,
      '[' || c.id || '] ' || c.label || ', got ' || coalesce(s, 'no error'));
  end loop;
  reset role;

  perform test_as('00000000-0000-0000-0000-000000000a03');
  perform test_assert(not can_record_on_site('20000000-0000-0000-0000-0000000000a2'),
    '[2.07] and the supervisor cannot record there until it is approved');
  reset role;
end $$;

rollback;
