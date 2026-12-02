-- Identity & Access: only the invited email can accept an invite (issue #298, ADR-065).
-- Owner: Ishant. Replaces ADR-019 I1 ("the link alone grants access").
--
-- Until now accept_invite() never compared the caller with the invite. The live E2E on
-- 1 Dec showed the cost: the owner, still signed in, opened the project manager's link and
-- used it up, so no project manager joined. On main it was worse: since ADR-059 G5 an
-- existing member takes the invited role, so any link-holder could change their own role.
--
-- Now the caller's confirmed email must equal invites.email (stored lower case by
-- create_invite). A different or unconfirmed email raises PT403 and the call rolls back,
-- so the invite stays unused and nothing changes. Every other refusal (unknown, expired,
-- revoked, used, malformed) still returns null (ADR-019 I5). The check comes after the
-- token is found, so it reveals nothing to someone who does not already hold a valid link,
-- and PT403 does not say which address was invited.
--
-- The confirmed-email condition matters: if the project ever allowed sign-in before
-- confirmation, anyone could sign up with the invited address and pass an email match.
--
-- Nothing else changes: same signature, same grants, same rate limit, same last-owner guard.
-- create or replace keeps the existing grants.

create or replace function public.accept_invite(p_token text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid       uuid := auth.uid();
  v_invite    public.invites%rowtype;
  v_email     text;
  v_confirmed timestamptz;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  perform public.enforce_rate_limit('accept_invite', 10, interval '1 hour');

  if p_token is null or char_length(p_token) <> 64 then
    return null;
  end if;

  select * into v_invite
    from public.invites i
   where i.token_hash = sha256(convert_to(p_token, 'UTF8'))
     for update;

  if not found
     or v_invite.accepted_at is not null
     or v_invite.revoked_at is not null
     or v_invite.expires_at <= now() then
    return null;
  end if;

  select lower(btrim(u.email)), u.email_confirmed_at
    into v_email, v_confirmed
    from auth.users u
   where u.id = v_uid;

  if v_email is distinct from v_invite.email or v_confirmed is null then
    raise exception 'this invite was sent to a different email address' using errcode = 'PT403';
  end if;

  insert into public.memberships (org_id, user_id, role)
  values (v_invite.org_id, v_uid, v_invite.role)
  on conflict (org_id, user_id) do update set role = excluded.role
    where public.memberships.role <> excluded.role;

  update public.invites
     set accepted_at = now(), accepted_by = v_uid
   where id = v_invite.id;

  return v_invite.org_id;
end;
$$;
