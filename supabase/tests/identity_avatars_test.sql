-- Identity & Access: the private avatars bucket (ADR-067). Positive and negative.
-- Size and MIME limits are enforced by the Storage API, so here the test checks that they are set.
begin;

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@x'),
  ('b0000000-0000-0000-0000-00000000000b', 'bob@x');
insert into public.organizations (id, name, created_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Org A', 'a0000000-0000-0000-0000-00000000000a');
insert into public.memberships (org_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', 'owner'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'supervisor');

-- The bucket is private, 512 KB, JPEG only.
do $$ begin
  perform test_assert(
    exists (select 1 from storage.buckets where id = 'avatars' and public = false
      and file_size_limit = 524288 and allowed_mime_types = array['image/jpeg']),
    'avatars bucket is private, 512 KB, jpeg only');
end $$;

-- Bob puts his own file, replaces it, reads it.
do $$
declare n int;
begin
  perform test_as('b0000000-0000-0000-0000-00000000000b');
  insert into storage.objects (bucket_id, name)
    values ('avatars', 'b0000000-0000-0000-0000-00000000000b/avatar.jpg');
  update storage.objects set metadata = '{"v":2}'
    where bucket_id = 'avatars' and name = 'b0000000-0000-0000-0000-00000000000b/avatar.jpg';
  get diagnostics n = row_count;
  perform test_assert(n = 1, 'bob replaces his own file');
  perform test_assert(
    exists (select 1 from storage.objects where bucket_id = 'avatars'
      and name = 'b0000000-0000-0000-0000-00000000000b/avatar.jpg'),
    'bob reads his own file');
  reset role;
end $$;

-- Alice puts hers too.
do $$ begin
  perform test_as('a0000000-0000-0000-0000-00000000000a');
  insert into storage.objects (bucket_id, name)
    values ('avatars', 'a0000000-0000-0000-0000-00000000000a/avatar.jpg');
  reset role;
end $$;

-- Another person, even the organisation's owner, cannot read, replace or delete it.
do $$
declare n int;
begin
  perform test_as('a0000000-0000-0000-0000-00000000000a');
  perform test_assert(
    not exists (select 1 from storage.objects where name = 'b0000000-0000-0000-0000-00000000000b/avatar.jpg'),
    'the owner cannot read a colleague''s file');
  update storage.objects set metadata = '{"hack":1}' where name = 'b0000000-0000-0000-0000-00000000000b/avatar.jpg';
  get diagnostics n = row_count;
  perform test_assert(n = 0, 'the owner cannot replace a colleague''s file');
  delete from storage.objects where name = 'b0000000-0000-0000-0000-00000000000b/avatar.jpg';
  get diagnostics n = row_count;
  perform test_assert(n = 0, 'the owner cannot delete a colleague''s file');
  reset role;
  perform test_assert(
    exists (select 1 from storage.objects where name = 'b0000000-0000-0000-0000-00000000000b/avatar.jpg'),
    'bob''s file is still there');
end $$;

-- Nobody writes into another person's folder, or a second file in their own.
do $$
declare denied int := 0;
begin
  perform test_as('b0000000-0000-0000-0000-00000000000b');
  begin insert into storage.objects (bucket_id, name) values ('avatars', 'a0000000-0000-0000-0000-00000000000a/other.jpg');
  exception when insufficient_privilege then denied := denied + 1; end;
  begin insert into storage.objects (bucket_id, name) values ('avatars', 'a0000000-0000-0000-0000-00000000000a/avatar.jpg');
  exception when insufficient_privilege then denied := denied + 1; end;
  begin insert into storage.objects (bucket_id, name) values ('avatars', 'b0000000-0000-0000-0000-00000000000b/second.jpg');
  exception when insufficient_privilege then denied := denied + 1; end;
  begin insert into storage.objects (bucket_id, name) values ('avatars', 'avatar.jpg');
  exception when insufficient_privilege then denied := denied + 1; end;
  perform test_assert(denied = 4, 'writes outside <own id>/avatar.jpg are refused');
  reset role;
end $$;

-- anon sees and writes nothing.
do $$
declare denied boolean := false;
begin
  perform test_as_anon();
  perform test_assert(not exists (select 1 from storage.objects where bucket_id = 'avatars'), 'anon reads nothing');
  begin insert into storage.objects (bucket_id, name) values ('avatars', 'b0000000-0000-0000-0000-00000000000b/avatar.jpg');
  exception when insufficient_privilege then denied := true; end;
  perform test_assert(denied, 'anon cannot write');
  reset role;
end $$;

-- Bob deletes his own file.
do $$
declare n int;
begin
  perform test_as('b0000000-0000-0000-0000-00000000000b');
  delete from storage.objects where bucket_id = 'avatars' and name = 'b0000000-0000-0000-0000-00000000000b/avatar.jpg';
  get diagnostics n = row_count;
  perform test_assert(n = 1, 'bob deletes his own file');
  reset role;
end $$;

rollback;
