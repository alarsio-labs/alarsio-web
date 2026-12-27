-- Identity & Access: who was invited and has not joined yet (#463).
--
-- A person can be assigned to a site only after they join, so whoever assigns needs to see the
-- ones still missing. invites_select shows the table to the owner alone, and a project manager
-- assigns too. This answers both, with no token and nothing a manager can change.
--
-- One row per email, its newest open invite. An owner invite is left out: an owner sees every
-- site and is never assigned. So is an email that already belongs to a member.
create function public.org_pending_invites(p_org_id uuid)
returns table (email text, role public.app_role, expired boolean)
language sql
stable
security definer
set search_path = public
as $$
  select distinct on (i.email) i.email, i.role, i.expires_at <= now()
    from public.invites i
   where public.can_manage_sites(p_org_id)
     and i.org_id = p_org_id
     and i.accepted_at is null
     and i.revoked_at is null
     and i.role <> 'owner'
     and not exists (
       select 1 from public.memberships m
         join auth.users u on u.id = m.user_id
        where m.org_id = i.org_id and lower(u.email) = i.email
     )
   order by i.email, i.created_at desc
   limit 50;
$$;

revoke all on function public.org_pending_invites(uuid) from public, anon;
grant execute on function public.org_pending_invites(uuid) to authenticated;
