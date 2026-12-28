-- Materials & Inventory: sub-items, for example steel by diameter. Issue #477. Owner: Nikhil.
--
-- A sub-item is an ordinary material on the same site that points at its parent. It keeps its own
-- stock, so balances, alerts, the ledger and old phones do not change. One level only: a parent
-- groups its sub-items on screen and nothing is summed, because units may differ.

alter table public.materials add column parent_id uuid;

-- The parent is on the same site. NO ACTION, not RESTRICT: the tenant purge deletes a parent and
-- its sub-items in one statement.
alter table public.materials
  add constraint materials_parent_fk foreign key (parent_id, site_id, org_id)
  references public.materials (id, site_id, org_id);

create index materials_parent_idx on public.materials (parent_id) where parent_id is not null;

-- Set when the material is created and fixed after: there is no update grant.
grant insert (parent_id) on public.materials to authenticated;

create function public.materials_check_parent()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if exists (select 1 from public.materials m where m.id = new.parent_id and m.parent_id is not null) then
    raise exception 'a sub-item cannot have its own sub-items' using errcode = '22023';
  end if;
  return new;
end;
$$;

revoke all on function public.materials_check_parent() from public, anon, authenticated;

create trigger materials_check_parent
  before insert on public.materials
  for each row when (new.parent_id is not null)
  execute function public.materials_check_parent();
