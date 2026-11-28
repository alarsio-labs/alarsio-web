-- Identity & Access: an owner removes a member. ADR-060.
--
--   1. site_assignments no longer points at memberships (Sites part, Manish): rows are never
--      deleted (D8), so that foreign key would block every removal of a member who was ever
--      assigned. The user must still be a member when an assignment is made (D9).
--   2. When a member row is deleted, their open assignments are closed in the same transaction,
--      so inviting the person again later cannot bring old site access back.
--   3. remove_member(): owner only. The last-owner guard (ADR-059) still protects the only owner.

-- ----------------------------------------------- Sites: assignments after removal
alter table public.site_assignments drop constraint site_assignments_member_fk;
alter table public.site_assignments
  add constraint site_assignments_user_fk foreign key (user_id) references auth.users (id);

-- AFTER insert, so a caller who may not assign still gets the policy's answer first, as the
-- old foreign key did. 23503 keeps the code the Sites pages already map (assign_member).
create function public.site_assignments_require_member()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.memberships m
    where m.org_id = new.org_id and m.user_id = new.user_id
  ) then
    raise exception 'user is not a member of this organisation' using errcode = '23503';
  end if;
  return null;
end;
$$;

-- The stamp trigger records auth.uid() as the closer, so this needs a signed-in caller:
-- remove_member() always has one, and it is the only client path to a delete on memberships.
create function public.site_assignments_close_for_removed_member()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.site_assignments
     set unassigned_at = now()
   where org_id = old.org_id and user_id = old.user_id and unassigned_at is null;
  return null;
end;
$$;

revoke all on function public.site_assignments_require_member()             from public, anon, authenticated;
revoke all on function public.site_assignments_close_for_removed_member()   from public, anon, authenticated;

create trigger site_assignments_require_member
  after insert on public.site_assignments
  for each row execute function public.site_assignments_require_member();

create trigger memberships_close_assignments
  after delete on public.memberships
  for each row execute function public.site_assignments_close_for_removed_member();

-- ----------------------------------------------------------------- remove_member
create function public.remove_member(p_org_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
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

  -- The last-owner guard (ADR-059) runs on this delete as it does on every writer.
  delete from public.memberships
   where org_id = p_org_id and user_id = p_user_id;
  if not found then
    raise exception 'not a member of this organization' using errcode = '22023';
  end if;
end;
$$;

revoke all on function public.remove_member(uuid, uuid) from public, anon;
grant execute on function public.remove_member(uuid, uuid) to authenticated;
