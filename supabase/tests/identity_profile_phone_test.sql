-- Identity & Access: a person edits their own name and phone (ADR-068). Positive and negative.
begin;

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@x'),
  ('b0000000-0000-0000-0000-00000000000b', 'bob@x');
insert into public.profiles (id, full_name) values
  ('a0000000-0000-0000-0000-00000000000a', 'Alice'),
  ('b0000000-0000-0000-0000-00000000000b', 'Bob');

-- Bob edits his own name and phone.
do $$
declare n int;
begin
  perform test_as('b0000000-0000-0000-0000-00000000000b');
  update public.profiles set full_name = 'Bobby', phone = '+91 98765 43210'
    where id = 'b0000000-0000-0000-0000-00000000000b';
  get diagnostics n = row_count;
  perform test_assert(n = 1, 'bob edits his own row');
  perform test_assert(
    (select phone from public.profiles where id = 'b0000000-0000-0000-0000-00000000000b') = '+91 98765 43210',
    'phone saved');
  update public.profiles set phone = null where id = 'b0000000-0000-0000-0000-00000000000b';
  perform test_assert(
    (select phone from public.profiles where id = 'b0000000-0000-0000-0000-00000000000b') is null,
    'phone can be cleared');
  reset role;
end $$;

-- Bob changes 0 rows on Alice's profile and cannot even read it.
do $$
declare n int;
begin
  perform test_as('b0000000-0000-0000-0000-00000000000b');
  update public.profiles set phone = '9999999999' where id = 'a0000000-0000-0000-0000-00000000000a';
  get diagnostics n = row_count;
  perform test_assert(n = 0, 'bob cannot edit alice');
  perform test_assert(
    not exists (select 1 from public.profiles where id = 'a0000000-0000-0000-0000-00000000000a'),
    'bob cannot read alice');
  reset role;
end $$;

-- A bad phone and an empty name are refused.
do $$
declare bad int := 0;
begin
  perform test_as('b0000000-0000-0000-0000-00000000000b');
  begin update public.profiles set phone = 'abc' where id = 'b0000000-0000-0000-0000-00000000000b';
  exception when check_violation then bad := bad + 1; end;
  begin update public.profiles set phone = '123' where id = 'b0000000-0000-0000-0000-00000000000b';
  exception when check_violation then bad := bad + 1; end;
  begin update public.profiles set full_name = '   ' where id = 'b0000000-0000-0000-0000-00000000000b';
  exception when check_violation then bad := bad + 1; end;
  perform test_assert(bad = 3, 'bad phone and empty name refused');
  reset role;
end $$;

-- Other columns stay read-only for the user.
do $$
declare blocked boolean := false;
begin
  perform test_as('b0000000-0000-0000-0000-00000000000b');
  begin update public.profiles set created_at = now() where id = 'b0000000-0000-0000-0000-00000000000b';
  exception when insufficient_privilege then blocked := true; end;
  perform test_assert(blocked, 'created_at is not editable');
  reset role;
end $$;

-- anon cannot edit.
do $$
declare blocked boolean := false;
begin
  perform test_as_anon();
  begin update public.profiles set phone = '9999999999';
  exception when insufficient_privilege then blocked := true; end;
  perform test_assert(blocked, 'anon cannot edit profiles');
  reset role;
end $$;

-- The edit is audited.
do $$
begin
  perform test_assert(
    exists (select 1 from public.audit_log where table_name = 'profiles' and operation = 'UPDATE')
      and not exists (select 1 from public.audit_log where table_name = 'profiles'
      and (old_data ? 'phone' or new_data ? 'phone')),
    'phone edit is audited without old or new phone values');
end $$;

rollback;
