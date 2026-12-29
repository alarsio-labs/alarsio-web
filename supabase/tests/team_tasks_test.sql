-- Team tasks (#481): create and assign, comment, photo, done, days late on India's date, the module
-- switch, roles, the phone's push and append-only. Shim style, no pgTAP.
begin;

-- Org A: alice owner, carol PM (site 1), bob supervisor (site 1), dave accountant (site 1),
-- gina supervisor (no assignment). Org B: eve owner.
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@x'),
  ('b0000000-0000-0000-0000-00000000000b', 'bob@x'),
  ('c0000000-0000-0000-0000-00000000000c', 'carol@x'),
  ('d0000000-0000-0000-0000-00000000000d', 'dave@x'),
  ('e0000000-0000-0000-0000-00000000000e', 'eve@x'),
  ('90000000-0000-0000-0000-000000000009', 'gina@x');
insert into public.organizations (id, name, created_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Org A', 'a0000000-0000-0000-0000-00000000000a'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Org B', 'e0000000-0000-0000-0000-00000000000e');
insert into public.memberships (org_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', 'owner'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000c', 'project_manager'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'supervisor'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000d', 'accountant'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000009', 'supervisor'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-00000000000e', 'owner');
insert into public.sites (id, org_id, name, address, latitude, longitude, created_by) values
  ('51000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Site 1', 'x', 19.0, 73.0, 'a0000000-0000-0000-0000-00000000000a');
insert into public.site_assignments (org_id, site_id, user_id, assigned_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-00000000000a'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000d', 'a0000000-0000-0000-0000-00000000000a'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000c', 'a0000000-0000-0000-0000-00000000000a');

create function public.tk_try(p_uid uuid, p_sql text) returns text language plpgsql as $$
begin
  perform test_as(p_uid);
  execute p_sql;
  execute 'reset role';
  return 'ok';
exception when others then
  execute 'reset role';
  return sqlstate || ': ' || sqlerrm;
end $$;

-- What one signed-in user reads.
create function public.tk_read(p_uid uuid, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform test_as(p_uid);
  execute p_sql into v;
  execute 'reset role';
  return v;
end $$;

create function public.tk_id(p_prefix text, p_n int) returns uuid language sql immutable as $$
  select (p_prefix || '000000-0000-0000-0000-' || lpad(p_n::text, 12, '0'))::uuid
$$;

create function public.tk_push(p_uid uuid, p_entity text, p_id uuid, p_payload jsonb) returns text language plpgsql as $$
declare v jsonb;
begin
  perform test_as(p_uid);
  v := public.sync_push(jsonb_build_object('version', 1, 'device_id', 'd1', 'records', jsonb_build_array(jsonb_build_object(
    'entity', p_entity, 'record_id', p_id, 'payload', p_payload))));
  execute 'reset role';
  return concat_ws('/', v -> 'results' -> 0 ->> 'verdict', v -> 'results' -> 0 ->> 'reason');
end $$;

do $$
declare
  alice uuid := 'a0000000-0000-0000-0000-00000000000a';
  bob   uuid := 'b0000000-0000-0000-0000-00000000000b';
  carol uuid := 'c0000000-0000-0000-0000-00000000000c';
  dave  uuid := 'd0000000-0000-0000-0000-00000000000d';
  eve   uuid := 'e0000000-0000-0000-0000-00000000000e';
  gina  uuid := '90000000-0000-0000-0000-000000000009';
  org   text := 'aaaaaaaa-0000-0000-0000-000000000001';
  site  text := '51000000-0000-0000-0000-000000000001';
  today date := (now() at time zone 'Asia/Kolkata')::date;
  make  text := 'select public.create_task(%L, %L, %L, %L, %L)';
  seen  text := 'select count(*) from public.task_list';
  note  jsonb;
  photo jsonb;
  r text;
begin
  -- Off: nothing is written.
  r := tk_try(carol, format(make, tk_id('7a', 1), site, 'Order cement', bob, today));
  perform test_assert(r like 'PS411%', 'no task while off: ' || r);
  r := tk_try(alice, format('select public.set_module_enabled(%L, ''team_tasks'', true)', org));
  perform test_assert(r = 'ok', 'the owner switches the module on: ' || r);

  -- Create and assign: the owner or the site's project manager, to someone on the site.
  r := tk_try(bob, format(make, tk_id('7a', 1), site, 'Order cement', bob, today));
  perform test_assert(r like '42501%', 'a supervisor cannot create a task: ' || r);
  r := tk_try(dave, format(make, tk_id('7a', 1), site, 'Order cement', bob, today));
  perform test_assert(r like '42501%', 'an accountant cannot create a task: ' || r);
  r := tk_try(eve, format(make, tk_id('7a', 1), site, 'Order cement', eve, today));
  perform test_assert(r like '42501%', 'another organisation cannot create one: ' || r);
  r := tk_try(carol, format(make, tk_id('7a', 1), site, 'Order cement', gina, today));
  perform test_assert(r like '22023%', 'not to someone off the site: ' || r);
  r := tk_try(carol, format(make, tk_id('7a', 1), site, '   ', bob, today));
  perform test_assert(r like '22023%', 'a task needs a title: ' || r);
  r := tk_try(carol, format(make, tk_id('7a', 1), site, 'Order cement', bob, today - 3));
  perform test_assert(r = 'ok', 'a project manager assigns a task: ' || r);
  r := tk_try(carol, format(make, tk_id('7a', 1), site, 'Order cement', bob, today - 3));
  perform test_assert(r = 'ok', 'the same task again is accepted: ' || r);
  r := tk_try(carol, format(make, tk_id('7a', 1), site, 'Order steel', bob, today - 3));
  perform test_assert(r like '23505%', 'one id holds one task: ' || r);
  r := tk_try(alice, format(make, tk_id('7a', 2), site, 'Check shuttering', bob, today));
  perform test_assert(r = 'ok', 'the owner assigns a task: ' || r);
  r := tk_try(alice, format(make, tk_id('7a', 3), site, 'Call the supplier', alice, today + 1));
  perform test_assert(r = 'ok', 'a task for yourself: ' || r);

  -- Who reads: the person it is for, and whoever manages the site.
  perform test_assert(tk_read(bob, seen) = '2', 'the assignee reads their tasks only');
  perform test_assert(tk_read(carol, seen) = '3', 'the project manager reads the site''s tasks');
  perform test_assert(tk_read(dave, seen) = '0', 'an accountant with no task reads none');
  perform test_assert(tk_read(gina, seen) = '0', 'an unassigned supervisor reads none');
  perform test_assert(tk_read(eve, seen) = '0', 'another organisation reads none');

  -- Days late, on India's calendar: midnight in India is 18:30 UTC.
  perform test_assert(public.task_days_late('2027-01-10', null, '2027-01-10 18:29:00+00') = 0,
    'still the due date in India');
  perform test_assert(public.task_days_late('2027-01-10', null, '2027-01-10 18:30:00+00') = 1,
    'one day late from India''s midnight');
  perform test_assert(public.task_days_late('2027-01-10', '2027-01-20 00:00:00+00', '2027-01-25 00:00:00+00') = 0,
    'a done task is not late');
  r := tk_read(carol, 'select string_agg(bucket || '':'' || days_late, '','' order by due_on) from public.task_list');
  perform test_assert(r = 'overdue:3,due_today:0,upcoming:0', 'the three open buckets: ' || r);

  -- Comment from the phone.
  note := jsonb_build_object('site_id', site, 'task_id', tk_id('7a', 1), 'body', 'Ordered 40 bags');
  r := tk_push(gina, 'task_comments', tk_id('c0', 1), note);
  perform test_assert(r = 'rejected/permission_denied', 'only the assignee or a manager comments: ' || r);
  r := tk_push(bob, 'task_comments', tk_id('c0', 1), note);
  perform test_assert(r = 'accepted', 'the assignee comments: ' || r);
  r := tk_push(bob, 'task_comments', tk_id('c0', 1), note);
  perform test_assert(r = 'accepted', 'a replay is one comment: ' || r);
  perform test_assert(tk_read(carol, 'select count(*) from public.task_comments') = '1', 'the manager reads it');
  perform test_assert(tk_read(dave, 'select count(*) from public.task_comments') = '0',
    'a comment is read only with its task');
  r := tk_try(bob, 'insert into public.task_comments (org_id) values (gen_random_uuid())');
  perform test_assert(r like '42501%', 'no direct insert: ' || r);
  begin
    update public.task_comments set body = 'changed';
    r := 'ok';
  exception when others then r := sqlstate;
  end;
  perform test_assert(r = '42501', 'a comment never changes: ' || r);

  -- Photo from the phone.
  photo := jsonb_build_object('site_id', site, 'task_id', tk_id('7a', 1),
    'storage_path', format('%s/%s/%s/%s.jpg', org, site, tk_id('7a', 1), tk_id('f0', 1)),
    'size_bytes', 1000, 'content_type', 'image/jpeg');
  r := tk_push(gina, 'task_photos', tk_id('f0', 1), photo);
  perform test_assert(r = 'rejected/permission_denied', 'no photo on a task you cannot read: ' || r);
  r := tk_push(bob, 'task_photos', tk_id('f0', 1), photo);
  perform test_assert(r = 'accepted', 'the assignee adds a photo: ' || r);

  -- Done, at the time the phone says, and only once.
  r := tk_push(gina, 'task_completions', tk_id('7a', 1), jsonb_build_object('done_at', now()));
  perform test_assert(r = 'rejected/permission_denied', 'only the assignee or a manager marks done: ' || r);
  r := tk_push(bob, 'task_completions', tk_id('7a', 1), jsonb_build_object('done_at', now() + interval '2 days'));
  perform test_assert(r = 'accepted', 'the assignee marks it done: ' || r);
  perform test_assert(exists (select 1 from public.tasks where id = tk_id('7a', 1) and done_by = bob and done_at <= now()),
    'done by the assignee, never in the future');
  r := tk_try(carol, format('select public.complete_task(%L)', tk_id('7a', 1)));
  perform test_assert(r = 'ok', 'done again changes nothing: ' || r);
  perform test_assert((select done_by from public.tasks where id = tk_id('7a', 1)) = bob, 'the first mark stays');
  r := tk_read(bob, format('select bucket || '':'' || days_late from public.task_list where id = %L', tk_id('7a', 1)));
  perform test_assert(r = 'done:0', 'a done task moves to Done: ' || r);
  begin
    update public.tasks set title = 'changed' where id = tk_id('7a', 2);
    r := 'ok';
  exception when others then r := sqlstate;
  end;
  perform test_assert(r = '42501', 'a task is never edited: ' || r);

  -- Off again: writes are refused, the accepted ones still answer, reads stay.
  r := tk_try(alice, format('select public.set_module_enabled(%L, ''team_tasks'', false)', org));
  r := tk_push(bob, 'task_comments', tk_id('c0', 2), note);
  perform test_assert(r = 'rejected/module_off', 'no comment while off: ' || r);
  r := tk_push(bob, 'task_completions', tk_id('7a', 2), jsonb_build_object('done_at', now()));
  perform test_assert(r = 'rejected/module_off', 'no done while off: ' || r);
  r := tk_push(bob, 'task_comments', tk_id('c0', 1), note);
  perform test_assert(r = 'accepted', 'a replay still answers: ' || r);
  perform test_assert(tk_read(bob, seen) = '2', 'reads stay while off');
end $$;

rollback;
