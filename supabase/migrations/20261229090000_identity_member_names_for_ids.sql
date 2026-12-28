-- Identity & Access: member_names_for_ids(), names for the "Entered by" column on money
-- lists (issue #468, ADR-093). Owner: Identity.
--
-- org_member_names() (ADR-044) is for owners and project managers, who assign people. An
-- accountant or a supervisor reads money rows and needs to see who entered them. This gives
-- names only, only for the user ids asked for, and only to someone who can read money:
-- can_view_wages for the organisation, or can_record_on_site for one of its sites. A user id
-- that is not a member of the organisation gives no row. No role, email or phone.

create function public.member_names_for_ids(p_org_id uuid, p_user_ids uuid[])
returns table (user_id uuid, full_name text)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_org_id is null
     or not (public.can_view_wages(p_org_id)
             or exists (select 1 from public.sites s
                         where s.org_id = p_org_id and public.can_record_on_site(s.id))) then
    raise exception 'not permitted to read this organization''s names' using errcode = '42501';
  end if;

  return query
    select m.user_id, p.full_name
      from public.memberships m
      left join public.profiles p on p.id = m.user_id
     where m.org_id = p_org_id
       and m.user_id = any (p_user_ids);
end;
$$;

revoke all on function public.member_names_for_ids(uuid, uuid[]) from public, anon;
grant execute on function public.member_names_for_ids(uuid, uuid[]) to authenticated;
