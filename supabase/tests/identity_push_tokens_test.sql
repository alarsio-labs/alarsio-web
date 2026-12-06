-- Identity & Access: push tokens and the private send function (ADR-075). Positive and negative.
begin;

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@x'),
  ('b0000000-0000-0000-0000-00000000000b', 'bob@x');
insert into public.profiles (id, full_name) values
  ('a0000000-0000-0000-0000-00000000000a', 'Alice'),
  ('b0000000-0000-0000-0000-00000000000b', 'Bob');

-- Alice registers a phone, twice (no duplicate), and a second one.
do $$
begin
  perform test_as('a0000000-0000-0000-0000-00000000000a');
  perform public.register_push_token('ExponentPushToken[phone-one-aaaaaaaa]');
  perform public.register_push_token('ExponentPushToken[phone-one-aaaaaaaa]');
  perform public.register_push_token('ExponentPushToken[phone-two-aaaaaaaa]');
  perform test_assert(
    (select push_tokens from public.profiles where id = 'a0000000-0000-0000-0000-00000000000a')
      = array['ExponentPushToken[phone-one-aaaaaaaa]', 'ExponentPushToken[phone-two-aaaaaaaa]'],
    'two phones, no duplicate, newest last');
  reset role;
end $$;

-- Bob signs in on Alice's phone: it moves to Bob and stops notifying Alice.
do $$
begin
  perform test_as('b0000000-0000-0000-0000-00000000000b');
  perform public.register_push_token('ExponentPushToken[phone-two-aaaaaaaa]');
  reset role;
  perform test_assert(
    (select push_tokens from public.profiles where id = 'a0000000-0000-0000-0000-00000000000a')
      = array['ExponentPushToken[phone-one-aaaaaaaa]'],
    'a shared phone leaves the first person');
  perform test_assert(
    (select push_tokens from public.profiles where id = 'b0000000-0000-0000-0000-00000000000b')
      = array['ExponentPushToken[phone-two-aaaaaaaa]'],
    'and belongs to the new one');
end $$;

-- Only the latest five phones are kept.
do $$
declare i int;
begin
  perform test_as('b0000000-0000-0000-0000-00000000000b');
  for i in 1..7 loop
    perform public.register_push_token('ExponentPushToken[bulk-' || i || '-bbbbbbbbbb]');
  end loop;
  perform test_assert(
    (select cardinality(push_tokens) from public.profiles where id = 'b0000000-0000-0000-0000-00000000000b') = 5,
    'five phones at most');
  perform test_assert(
    (select push_tokens[5] from public.profiles where id = 'b0000000-0000-0000-0000-00000000000b')
      = 'ExponentPushToken[bulk-7-bbbbbbbbbb]',
    'the newest is kept');
  reset role;
end $$;

-- A bad token is refused, and so is anon.
do $$
declare bad int := 0; blocked boolean := false;
begin
  perform test_as('b0000000-0000-0000-0000-00000000000b');
  begin perform public.register_push_token('not a token');
  exception when invalid_parameter_value then bad := bad + 1; end;
  begin perform public.register_push_token(null);
  exception when invalid_parameter_value then bad := bad + 1; end;
  perform test_assert(bad = 2, 'a malformed token is refused');
  reset role;

  perform test_as_anon();
  begin perform public.register_push_token('ExponentPushToken[anon-token-aaaa]');
  exception when insufficient_privilege then blocked := true; end;
  perform test_assert(blocked, 'anon cannot register');
  reset role;
end $$;

-- A person cannot write the list directly, and cannot call the send function.
do $$
declare blocked int := 0;
begin
  perform test_as('a0000000-0000-0000-0000-00000000000a');
  begin update public.profiles set push_tokens = array['ExponentPushToken[direct-write-aaaa]']
    where id = 'a0000000-0000-0000-0000-00000000000a';
  exception when insufficient_privilege then blocked := blocked + 1; end;
  begin perform public.notify_users(array['a0000000-0000-0000-0000-00000000000a']::uuid[], 't', 'b', 'k');
  exception when insufficient_privilege then blocked := blocked + 1; end;
  perform test_assert(blocked = 2, 'no direct write, no direct send');
  reset role;
end $$;

-- Unregister removes only the caller's own entry.
do $$
begin
  perform test_as('a0000000-0000-0000-0000-00000000000a');
  perform public.unregister_push_token('ExponentPushToken[phone-one-aaaaaaaa]');
  perform public.unregister_push_token('ExponentPushToken[bulk-7-bbbbbbbbbb]');
  reset role;
  perform test_assert(
    (select cardinality(push_tokens) from public.profiles where id = 'a0000000-0000-0000-0000-00000000000a') = 0,
    'alice removed her phone');
  perform test_assert(
    'ExponentPushToken[bulk-7-bbbbbbbbbb]' = any (select unnest(push_tokens) from public.profiles where id = 'b0000000-0000-0000-0000-00000000000b'),
    'alice cannot remove bobs phone');
end $$;

-- notify_users counts what it sends, skips people with no phone and closed accounts.
do $$
begin
  perform test_assert(
    public.notify_users(array['a0000000-0000-0000-0000-00000000000a', 'b0000000-0000-0000-0000-00000000000b']::uuid[], 't', 'b', 'k') = 5,
    'one message per phone, none for a person without one');
  update auth.users set banned_until = 'infinity' where id = 'b0000000-0000-0000-0000-00000000000b';
  perform test_assert(
    public.notify_users(array['b0000000-0000-0000-0000-00000000000b']::uuid[], 't', 'b', 'k') = 0,
    'nothing for a deleted or banned account');
  update auth.users set banned_until = null where id = 'b0000000-0000-0000-0000-00000000000b';
end $$;

rollback;
