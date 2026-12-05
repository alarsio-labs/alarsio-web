-- Identity (ADR-069). Preserve the opaque principal and its ledger references.

create function public.is_active_account()
returns boolean language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from auth.users u
     where u.id = auth.uid() and coalesce(u.banned_until, '-infinity') <= now()
  )
$$;

revoke all on function public.is_active_account() from public, anon;
grant execute on function public.is_active_account() to authenticated;

create or replace function public.create_organization(p_name text, p_timezone text default 'Asia/Kolkata')
returns uuid language plpgsql security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_org uuid;
begin
  perform 1 from auth.users u
   where u.id = v_uid and coalesce(u.banned_until, '-infinity') <= now() for share;
  if not found then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_name is null or char_length(btrim(p_name)) not between 1 and 120 then
    raise exception 'invalid organization name' using errcode = '22023';
  end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = p_timezone) then
    raise exception 'invalid timezone' using errcode = '22023';
  end if;
  insert into public.organizations (name, timezone, created_by)
  values (btrim(p_name), p_timezone, v_uid)
  returning id into v_org;
  insert into public.memberships (org_id, user_id, role) values (v_org, v_uid, 'owner');
  return v_org;
end;
$$;

-- The profile and avatar write policies share the principal lock with deletion.
-- Either the write finishes before the file check, or the ban rejects it.
create function public.can_write_own_profile()
returns boolean language plpgsql security definer
set search_path = public
as $$
begin
  perform 1 from auth.users u
   where u.id = auth.uid() and coalesce(u.banned_until, '-infinity') <= now() for share;
  return found;
end;
$$;

revoke all on function public.can_write_own_profile() from public, anon;
grant execute on function public.can_write_own_profile() to authenticated;

alter policy profiles_select on public.profiles
  using (id = auth.uid() and public.is_active_account());
alter policy profiles_insert on public.profiles
  with check (id = auth.uid() and public.can_write_own_profile());
alter policy profiles_update on public.profiles
  using (id = auth.uid() and public.can_write_own_profile())
  with check (id = auth.uid() and public.can_write_own_profile());

alter policy avatars_objects_select on storage.objects
  using (bucket_id = 'avatars' and name = auth.uid()::text || '/avatar.jpg' and public.is_active_account());
alter policy avatars_objects_insert on storage.objects
  with check (bucket_id = 'avatars' and name = auth.uid()::text || '/avatar.jpg' and public.can_write_own_profile());
alter policy avatars_objects_update on storage.objects
  using (bucket_id = 'avatars' and name = auth.uid()::text || '/avatar.jpg' and public.can_write_own_profile())
  with check (bucket_id = 'avatars' and name = auth.uid()::text || '/avatar.jpg' and public.can_write_own_profile());
alter policy avatars_objects_delete on storage.objects
  using (bucket_id = 'avatars' and name = auth.uid()::text || '/avatar.jpg' and public.is_active_account());

-- The verified JWT supplies the method and time. Refreshing a session does
-- not create a password event. The session row also rules out revoked JWTs.
create function public.prepare_my_account_deletion()
returns void language plpgsql security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_claims jsonb := auth.jwt();
  v_now bigint := floor(extract(epoch from now()))::bigint;
begin
  perform 1 from auth.users u
   where u.id = v_uid and coalesce(u.banned_until, '-infinity') <= now()
     for no key update;
  if not found then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if not exists (
    select 1 from auth.sessions s where s.user_id = v_uid
      and s.id::text = v_claims ->> 'session_id' and (s.not_after is null or s.not_after > now())
  ) or not coalesce(jsonb_path_exists(
    v_claims, '$.amr[*] ? (@.method == "password" && @.timestamp >= $earliest && @.timestamp <= $latest)',
    jsonb_build_object('earliest', v_now - 300, 'latest', v_now)
  ), false) then
    raise exception 'recent password sign-in required' using errcode = 'PT401';
  end if;
  if exists (
    select 1 from public.memberships mine where mine.user_id = v_uid and mine.role = 'owner'
      and not exists (
        select 1 from public.memberships colleague
         where colleague.org_id = mine.org_id and colleague.role = 'owner' and colleague.user_id <> v_uid
      )
  ) then
    raise exception 'an organization needs at least one owner' using errcode = 'PT422';
  end if;
end;
$$;

revoke all on function public.prepare_my_account_deletion() from public, anon;
grant execute on function public.prepare_my_account_deletion() to authenticated;

-- Audit owns the staff allowlist. The Identity deletion invokes this private
-- helper within the same transaction to retire the caller's staff access.
create function public.clear_my_staff_access()
returns void language sql security definer
set search_path = public
as $$
  delete from public.staff_members where user_id = auth.uid()
$$;

revoke all on function public.clear_my_staff_access() from public, anon, authenticated;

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
  update public.profiles set full_name = 'Deleted user', phone = null where id = v_uid;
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
