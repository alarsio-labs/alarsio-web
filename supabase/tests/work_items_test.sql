-- Daily Reporting: site_work_items, work_quantities on a report and site_work_progress.
-- Issue #436, ADR-086. Positive and negative. Runs on the team runner (shim, no pgTAP).
begin;

-- Org A: alice owner, carol PM of site 1, bob supervisor of site 1. Org B: eve owner.
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@x'),
  ('b0000000-0000-0000-0000-00000000000b', 'bob@x'),
  ('c0000000-0000-0000-0000-00000000000c', 'carol@x'),
  ('e0000000-0000-0000-0000-00000000000e', 'eve@x');
insert into public.organizations (id, name, created_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Org A', 'a0000000-0000-0000-0000-00000000000a'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Org B', 'e0000000-0000-0000-0000-00000000000e');
insert into public.memberships (org_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', 'owner'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000c', 'project_manager'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'supervisor'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-00000000000e', 'owner');
insert into public.sites (id, org_id, name, address, latitude, longitude, created_by) values
  ('51000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Site 1', 'x', 19.0, 73.0, 'a0000000-0000-0000-0000-00000000000a'),
  ('51000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'Site 2', 'x', 19.1, 73.1, 'a0000000-0000-0000-0000-00000000000a');
insert into public.site_assignments (org_id, site_id, user_id, assigned_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-00000000000a'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000c', 'a0000000-0000-0000-0000-00000000000a');

-- ------------------------------------------------------------------ helpers

create function public.wi_today() returns date language sql stable as $$
  select (now() at time zone 'Asia/Kolkata')::date
$$;

-- Run one statement as a user: the rows it touched, or its SQLSTATE.
create function public.wi_try(p_uid uuid, p_sql text) returns text language plpgsql as $$
declare v_rows bigint;
begin
  perform test_as(p_uid);
  execute p_sql;
  get diagnostics v_rows = row_count;
  execute 'reset role';
  return v_rows::text;
exception when others then
  execute 'reset role';
  return sqlstate;
end $$;

-- An item on a site, dated relative to today.
create function public.wi_item(p_id uuid, p_site uuid, p_start int, p_end int) returns text language sql as $$
  select format(
    'insert into public.site_work_items (id, org_id, site_id, name, unit, target_quantity, start_date, end_date)
     values (%L, %L, %L, %L, %L, 100, %L, %L)',
    p_id, 'aaaaaaaa-0000-0000-0000-000000000001', p_site, 'Brickwork', 'sqft',
    public.wi_today() + p_start, public.wi_today() + p_end)
$$;

create function public.wi_report(p_days int) returns jsonb language sql as $$
  select jsonb_build_object(
    'org_id', 'aaaaaaaa-0000-0000-0000-000000000001', 'site_id', '51000000-0000-0000-0000-000000000001',
    'report_date', public.wi_today() + p_days, 'status', 'submitted', 'headcount', 12, 'work_done', 'Brickwork')
$$;

-- Push one report as bob and return "verdict:reason".
create function public.wi_push(p_id uuid, p_payload jsonb) returns text language plpgsql as $$
declare v jsonb;
begin
  perform test_as('b0000000-0000-0000-0000-00000000000b');
  v := public.sync_push(jsonb_build_object('version', 1, 'device_id', 'test-phone', 'records',
         jsonb_build_array(jsonb_build_object('entity', 'daily_reports', 'record_id', p_id, 'payload', p_payload))));
  execute 'reset role';
  return (v -> 'results' -> 0 ->> 'verdict') || ':' || coalesce(v -> 'results' -> 0 ->> 'reason', '-');
end $$;

-- ------------------------------------------------------- who may set targets

do $$
declare
  alice constant uuid := 'a0000000-0000-0000-0000-00000000000a';
  bob   constant uuid := 'b0000000-0000-0000-0000-00000000000b';
  carol constant uuid := 'c0000000-0000-0000-0000-00000000000c';
  eve   constant uuid := 'e0000000-0000-0000-0000-00000000000e';
  s1    constant uuid := '51000000-0000-0000-0000-000000000001';
  s2    constant uuid := '51000000-0000-0000-0000-000000000002';
  i1    constant uuid := '11000000-0000-0000-0000-000000000001';
  r     text;
begin
  -- i1: ten days ending today. i2: started today. i3: ended yesterday. i4: on site 2.
  r := public.wi_try(alice, public.wi_item(i1, s1, -9, 0));
  perform test_assert(r = '1', 'the owner adds a work item, got ' || r);
  r := public.wi_try(carol, public.wi_item('11000000-0000-0000-0000-000000000002', s1, 0, 9));
  perform test_assert(r = '1', 'the site''s project manager adds one, got ' || r);
  perform test_assert(public.wi_try(alice, public.wi_item('11000000-0000-0000-0000-000000000003', s1, -5, -1)) = '1', 'item 3');
  perform test_assert(public.wi_try(alice, public.wi_item('11000000-0000-0000-0000-000000000004', s2, 0, 9)) = '1', 'item 4');

  r := public.wi_try(bob, public.wi_item(gen_random_uuid(), s1, 0, 9));
  perform test_assert(r = '42501', 'a supervisor cannot add one, got ' || r);
  r := public.wi_try(carol, public.wi_item(gen_random_uuid(), s2, 0, 9));
  perform test_assert(r = '42501', 'a project manager cannot add one on an unassigned site, got ' || r);
  r := public.wi_try(eve, public.wi_item(gen_random_uuid(), s1, 0, 9));
  perform test_assert(r = '42501', 'another organisation cannot add one, got ' || r);
  r := public.wi_try(alice, public.wi_item(gen_random_uuid(), s1, 0, -1));
  perform test_assert(r = '23514', 'the end cannot be before the start, got ' || r);

  r := public.wi_try(eve, 'select 1 from public.site_work_items');
  perform test_assert(r = '0', 'another organisation sees none, got ' || r);
  r := public.wi_try(bob, 'select 1 from public.site_work_items');
  perform test_assert(r = '3', 'a supervisor sees the items of their site only, got ' || r);
  r := public.wi_try(bob, 'update public.site_work_items set target_quantity = 1');
  perform test_assert(r = '0', 'a supervisor changes no target, got ' || r);
  r := public.wi_try(alice, format('update public.site_work_items set unit = %L where id = %L', 'cum', i1));
  perform test_assert(r = '42501', 'the unit never changes, got ' || r);
  r := public.wi_try(alice, format('delete from public.site_work_items where id = %L', i1));
  perform test_assert(r = '42501', 'nothing is deleted, got ' || r);
  r := public.wi_try(carol, format('update public.site_work_items set name = %L where id = %L', 'Plaster', i1));
  perform test_assert(r = '1', 'the project manager renames one, got ' || r);
end $$;

-- ------------------------------------------------ quantities through the phone

do $$
declare
  i1  constant text := '11000000-0000-0000-0000-000000000001';
  i2  constant text := '11000000-0000-0000-0000-000000000002';
  rep constant uuid := 'd4000000-0000-0000-0000-000000000001';
  p   jsonb;
  r   text;
  v_audit bigint;
begin
  p := public.wi_report(-1) || jsonb_build_object('work_quantities', jsonb_build_object(i1, 30, i2, 5));
  r := public.wi_push(rep, p);
  perform test_assert(r = 'accepted:-', 'a report with quantities is accepted, got ' || r);

  select count(*) into v_audit from public.audit_log where row_id = rep;
  r := public.wi_push(rep, p);
  perform test_assert(r = 'accepted:-' and (select count(*) from public.audit_log where row_id = rep) = v_audit,
    'a replay is accepted and writes nothing, got ' || r);

  r := public.wi_push(rep, public.wi_report(-1) || '{"headcount": 13, "edit_reason": "recount"}');
  perform test_assert(r = 'accepted:-'
    and (select work_quantities = jsonb_build_object(i1, 30, i2, 5) from public.daily_reports where id = rep),
    'a push without quantities keeps them, got ' || r);

  p := public.wi_report(-1) || jsonb_build_object('headcount', 13, 'work_quantities', jsonb_build_object(i1, 40));
  r := public.wi_push(rep, p);
  perform test_assert(r = 'rejected:invalid_input', 'a changed quantity needs a reason, got ' || r);
  r := public.wi_push(rep, p || '{"edit_reason": "measured again"}');
  perform test_assert(r = 'accepted:-'
    and (select work_quantities = jsonb_build_object(i1, 40, i2, 5) from public.daily_reports where id = rep),
    'with a reason it changes that item only, got ' || r);
  perform test_assert(
    (select work_quantities = jsonb_build_object(i1, 30, i2, 5)
       from public.daily_report_revisions where report_id = rep order by revision_no desc limit 1),
    'the revision keeps the old quantities');

  -- A draft does not count.
  r := public.wi_push(gen_random_uuid(), public.wi_report(0)
         || jsonb_build_object('status', 'draft', 'work_quantities', jsonb_build_object(i1, 20)));
  perform test_assert(r = 'accepted:-', 'a draft with quantities is accepted, got ' || r);
  perform test_assert((select done_quantity = 40 from public.site_work_progress where id::text = i1),
    'done counts submitted reports only');

  r := public.wi_push(gen_random_uuid(), public.wi_report(-2) || jsonb_build_object('work_quantities', jsonb_build_object(i1, -1)));
  perform test_assert(r = 'rejected:invalid_input', 'a negative quantity is refused, got ' || r);
  r := public.wi_push(gen_random_uuid(), public.wi_report(-2) || jsonb_build_object('work_quantities', jsonb_build_object(i1, '5')));
  perform test_assert(r = 'rejected:invalid_input', 'a quantity is a number, got ' || r);
  r := public.wi_push(gen_random_uuid(), public.wi_report(-2)
         || jsonb_build_object('work_quantities', jsonb_build_object('11000000-0000-0000-0000-000000000004', 1)));
  perform test_assert(r = 'rejected:invalid_input', 'another site''s item is refused, got ' || r);

  -- A reviewed report is final.
  perform test_as('a0000000-0000-0000-0000-00000000000a');
  perform public.review_daily_report(rep);
  execute 'reset role';
  r := public.wi_push(rep, p || jsonb_build_object('work_quantities', jsonb_build_object(i1, 90), 'edit_reason', 'late'));
  perform test_assert(r = 'conflict:reviewed', 'a reviewed report keeps its quantities, got ' || r);
end $$;

-- ----------------------------------------------- after being taken off a site

do $$
declare
  r text;
begin
  update public.site_assignments
     set unassigned_at = now(), unassigned_by = 'a0000000-0000-0000-0000-00000000000a'
   where user_id = 'b0000000-0000-0000-0000-00000000000b';
  r := public.wi_push(gen_random_uuid(), public.wi_report(-3)
         || jsonb_build_object('work_quantities', jsonb_build_object('11000000-0000-0000-0000-000000000001', 1)));
  perform test_assert(r = 'rejected:permission_denied', 'a removed supervisor is told it is permission, got ' || r);
end $$;

-- ---------------------------------------------------- progress and "behind"

do $$
declare
  r record;
begin
  -- 40 of 100 done, nine of ten days passed.
  select * into r from public.site_work_progress where id = '11000000-0000-0000-0000-000000000001';
  perform test_assert(r.behind and r.daily_quantity_needed = 60, 'behind, with 60 needed today');
  -- Started today: nothing is due yet.
  select * into r from public.site_work_progress where id = '11000000-0000-0000-0000-000000000002';
  perform test_assert(not r.behind and r.done_quantity = 5 and r.daily_quantity_needed = 9.5,
    'not behind on the first day, 95 over 10 days');
  -- Ended yesterday with work left.
  select * into r from public.site_work_progress where id = '11000000-0000-0000-0000-000000000003';
  perform test_assert(r.behind and r.daily_quantity_needed is null, 'past the end date is behind');

  update public.site_work_items set target_quantity = 40 where id = '11000000-0000-0000-0000-000000000001';
  update public.site_work_items set closed = true where id = '11000000-0000-0000-0000-000000000003';
  select * into r from public.site_work_progress where id = '11000000-0000-0000-0000-000000000001';
  perform test_assert(not r.behind and r.daily_quantity_needed = 0, 'a finished item needs nothing');
  select * into r from public.site_work_progress where id = '11000000-0000-0000-0000-000000000003';
  perform test_assert(not r.behind, 'a closed item is not behind');

  perform test_assert(public.wi_try('e0000000-0000-0000-0000-00000000000e', 'select 1 from public.site_work_progress') = '0',
    'another organisation sees no progress');
end $$;

-- ------------------------------------------------------- tenant retention

do $$
declare
  v_org constant uuid := 'aaaaaaaa-0000-0000-0000-000000000001';
begin
  -- The purge is the database operator's: no signed-in user.
  perform set_config('request.jwt.claim.sub', '', true);
  perform public.record_tenant_closure(v_org);
  update public.tenant_closures set closed_at = now() - interval '90 days' where org_id = v_org;
  perform test_assert(public.purge_closed_tenant(v_org), 'the closed organisation is purged');
  perform test_assert(not exists (select 1 from public.site_work_items where org_id = v_org),
    'its work items go with its sites');
end $$;

rollback;
