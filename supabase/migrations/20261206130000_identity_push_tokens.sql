-- Identity & Access: push notification tokens and the one private send function (ADR-075).
-- Owner: Manish.
--
-- A token is a phone, not a person, so it lives on the profile as a short list: no new table,
-- no new export or audit rule. The audit snapshot already drops every text value that is not
-- on its allow-list (ADR-071), so a token never reaches audit_log.
--   register_push_token(token)    this phone belongs to the caller now (shared phones: last user wins)
--   unregister_push_token(token)  this phone stops getting the caller's notifications
--   notify_users(...)             private. Other modules' SECURITY DEFINER functions call it.
-- Delivery uses pg_net inside the database, so no key or secret is needed anywhere. Where pg_net
-- is not installed (the SQL test database), notify_users only counts what it would have sent.

begin;

alter table public.profiles
  add column push_tokens text[] not null default '{}'
  check (cardinality(push_tokens) <= 5);

create function public.register_push_token(p_token text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not public.is_active_account() then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if p_token is null or p_token !~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,100}\]$' then
    raise exception 'invalid push token' using errcode = '22023';
  end if;
  perform public.enforce_rate_limit('push_token', 30, interval '1 hour');

  -- A phone that changes hands stops notifying the person who used it before.
  update public.profiles
     set push_tokens = array_remove(push_tokens, p_token)
   where id <> v_uid and p_token = any (push_tokens);

  -- Newest last; keep the latest five phones.
  update public.profiles
     set push_tokens = (
       select coalesce(array_agg(t order by n), '{}')
         from (select t, n from unnest(array_append(array_remove(push_tokens, p_token), p_token)) with ordinality u (t, n)
                order by n desc limit 5) s)
   where id = v_uid;
  if not found then
    raise exception 'profile missing' using errcode = 'P0002';
  end if;
end;
$$;

create function public.unregister_push_token(p_token text)
returns void
language sql
security definer
set search_path = public
as $$
  update public.profiles set push_tokens = array_remove(push_tokens, p_token) where id = auth.uid()
$$;

-- Returns how many notifications were handed to the push service. A delivery failure never
-- stops the caller's own work: a wage period still locks when the push service is down.
create function public.notify_users(p_user_ids uuid[], p_title text, p_body text, p_kind text)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_messages jsonb;
begin
  select jsonb_agg(jsonb_build_object(
           'to', t.token, 'title', p_title, 'body', p_body, 'sound', 'default',
           'channelId', 'default', 'data', jsonb_build_object('kind', p_kind)))
    into v_messages
    from public.profiles p
    join auth.users u on u.id = p.id and coalesce(u.banned_until, '-infinity') <= now()
    cross join lateral unnest(p.push_tokens) as t (token)
   where p.id = any (p_user_ids);

  if v_messages is null then
    return 0;
  end if;
  if to_regnamespace('net') is not null then
    begin
      perform net.http_post(url := 'https://exp.host/--/api/v2/push/send', body := v_messages);
    exception when others then
      null;
    end;
  end if;
  return jsonb_array_length(v_messages);
end;
$$;

revoke all on function public.register_push_token(text) from public, anon;
revoke all on function public.unregister_push_token(text) from public, anon;
revoke all on function public.notify_users(uuid[], text, text, text) from public, anon, authenticated;
grant execute on function public.register_push_token(text) to authenticated;
grant execute on function public.unregister_push_token(text) to authenticated;

-- Deleting an account also forgets its phones (ADR-066). Same function as ADR-069, one more column.
create or replace function public.delete_my_account()
returns void language plpgsql security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
begin
  perform public.prepare_my_account_deletion();
  if exists (
    select 1 from storage.objects
     where bucket_id = 'avatars' and name = v_uid::text || '/avatar.jpg'
  ) then
    raise exception 'remove profile picture through Storage first' using errcode = 'PT409';
  end if;
  perform public.enforce_rate_limit('delete_account', 3, interval '1 hour');

  select lower(btrim(email)) into v_email from auth.users where id = v_uid;
  delete from public.memberships where user_id = v_uid;
  update public.invites
     set email = 'deleted-' || id::text || '@deleted.invalid',
         token_hash = sha256(convert_to(gen_random_uuid()::text, 'UTF8')),
         revoked_at = case when accepted_at is null then coalesce(revoked_at, now()) end,
         revoked_by = case when accepted_at is null then coalesce(revoked_by, v_uid) end
   where email = v_email or accepted_by = v_uid;
  update public.profiles set full_name = 'Deleted user', phone = null, push_tokens = '{}' where id = v_uid;
  perform public.clear_my_staff_access();

  delete from auth.sessions where user_id = v_uid;
  delete from auth.refresh_tokens where user_id = v_uid::text;
  delete from auth.one_time_tokens where user_id = v_uid;
  delete from auth.mfa_factors where user_id = v_uid;
  delete from auth.identities where user_id = v_uid;
  update auth.users
     set email = null, phone = null, encrypted_password = null,
         raw_user_meta_data = '{}'::jsonb, raw_app_meta_data = '{}'::jsonb,
         email_change = '', phone_change = '',
         confirmation_token = '', recovery_token = '',
         email_change_token_current = '', email_change_token_new = '',
         phone_change_token = '', reauthentication_token = '',
         banned_until = 'infinity'
   where id = v_uid;
end;
$$;

commit;
