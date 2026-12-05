-- Identity (ADR-069). A verified invitation can add a member; only the owner
-- RPC can change their role. Membership changes also retire pending links.

revoke insert on public.memberships from authenticated;
revoke update (role) on public.memberships from authenticated;
drop policy memberships_insert on public.memberships;
drop policy memberships_update on public.memberships;

create function public.revoke_invites_for_membership_change()
returns trigger language plpgsql security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and new.role = old.role then
    return null;
  end if;

  update public.invites i
     set revoked_at = now(), revoked_by = auth.uid()
    from auth.users u
   where u.id = old.user_id
     and i.org_id = old.org_id and i.email = lower(btrim(u.email))
     and i.accepted_at is null and i.revoked_at is null
     and auth.uid() is not null;
  return null;
end;
$$;

revoke all on function public.revoke_invites_for_membership_change() from public, anon, authenticated;
create trigger memberships_revoke_invites
  after update of role or delete on public.memberships
  for each row execute function public.revoke_invites_for_membership_change();

create or replace function public.accept_invite(p_token text)
returns uuid language plpgsql security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_invite public.invites%rowtype;
  v_email text;
  v_confirmed timestamptz;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  perform public.enforce_rate_limit('accept_invite', 10, interval '1 hour');

  if p_token is null or char_length(p_token) <> 64 then
    return null;
  end if;

  -- Authorize the caller before taking the invite lock. This row lock orders
  -- acceptance against account deletion and membership updates for the user.
  select lower(btrim(u.email)), u.email_confirmed_at
    into v_email, v_confirmed
    from auth.users u
   where u.id = v_uid and coalesce(u.banned_until, '-infinity') <= now()
     for no key update;
  if not found then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  select * into v_invite from public.invites i
   where i.token_hash = sha256(convert_to(p_token, 'UTF8'))
     for update;
  if not found or v_invite.accepted_at is not null
      or v_invite.revoked_at is not null or v_invite.expires_at <= now() then
    return null;
  end if;
  if v_email is distinct from v_invite.email or v_confirmed is null then
    raise exception 'this invite was sent to a different email address' using errcode = 'PT403';
  end if;

  insert into public.memberships (org_id, user_id, role)
  values (v_invite.org_id, v_uid, v_invite.role)
  on conflict (org_id, user_id) do nothing;
  if not found then
    update public.invites set revoked_at = now(), revoked_by = v_uid where id = v_invite.id;
    return null;
  end if;

  update public.invites set accepted_at = now(), accepted_by = v_uid where id = v_invite.id;
  return v_invite.org_id;
end;
$$;

-- Order explicit Team mutations with accept_invite and delete_my_account.
create or replace function public.change_member_role(p_org_id uuid, p_user_id uuid, p_role public.app_role)
returns void language plpgsql security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_org_id is null or not public.is_org_owner(p_org_id) then
    raise exception 'not permitted to change roles in this organization' using errcode = '42501';
  end if;
  if p_user_id is null or p_role is null then
    raise exception 'invalid member or role' using errcode = '22023';
  end if;

  perform 1 from auth.users u where u.id = p_user_id for no key update;
  if not public.is_org_owner(p_org_id) then
    raise exception 'not permitted to change roles in this organization' using errcode = '42501';
  end if;
  update public.memberships set role = p_role where org_id = p_org_id and user_id = p_user_id;
  if not found then
    raise exception 'not a member of this organization' using errcode = '22023';
  end if;
end;
$$;

create or replace function public.remove_member(p_org_id uuid, p_user_id uuid)
returns void language plpgsql security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_org_id is null or not public.is_org_owner(p_org_id) then
    raise exception 'not permitted to remove members from this organization' using errcode = '42501';
  end if;
  if p_user_id is null or p_user_id = auth.uid() then
    raise exception 'invalid member' using errcode = '22023';
  end if;

  perform 1 from auth.users u where u.id = p_user_id for no key update;
  if not public.is_org_owner(p_org_id) then
    raise exception 'not permitted to remove members from this organization' using errcode = '42501';
  end if;
  delete from public.memberships where org_id = p_org_id and user_id = p_user_id;
  if not found then
    raise exception 'not a member of this organization' using errcode = '22023';
  end if;
end;
$$;
