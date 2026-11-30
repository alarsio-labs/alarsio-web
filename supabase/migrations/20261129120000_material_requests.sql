-- Materials: a supervisor requests material, the owner or a project manager decides. ADR-063.
--
--   1. material_requests: one row per request. Append-only in spirit: once decided it is
--      final, and a correction is a new request.
--   2. The supervisor inserts under RLS. The insert policy is can_record_on_site(), so a
--      site the owner has not approved (ADR-062) takes no request.
--   3. review_material_request(): the only way a request is decided. can_review_site().
--
-- Approving moves no stock. Stock moves only through apply_material_transaction().

-- ---------------------------------------------------------------- 1. table
create table public.material_requests (
  -- Made on the phone, so a replayed push lands on the same row.
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null,
  site_id      uuid not null,
  material_id  uuid not null,
  quantity     numeric(12,3) not null check (quantity > 0),
  note         text check (note is null or (note = btrim(note) and char_length(note) between 1 and 500)),
  status       text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  requested_by uuid not null references auth.users (id),
  requested_at timestamptz not null default now(),
  reviewed_by  uuid references auth.users (id),
  reviewed_at  timestamptz,
  reason       text check (reason is null or (reason = btrim(reason) and char_length(reason) between 1 and 1000)),

  -- The material must belong to this site and organisation.
  constraint material_requests_material_fk foreign key (material_id, site_id, org_id)
    references public.materials (id, site_id, org_id) on delete restrict,
  constraint material_requests_decision_consistent check (
    (status = 'pending') = (reviewed_at is null)
    and (reviewed_by is null or reviewed_at is not null)
    and (status = 'rejected') = (reason is not null)
  )
);

create index material_requests_site_idx on public.material_requests (site_id, requested_at desc);
create index material_requests_material_idx on public.material_requests (material_id);

-- ------------------------------------------------------------------- 2. RLS
alter table public.material_requests enable row level security;

-- A client may insert the request and nothing else: no update or delete grant, and no
-- grant on the decision columns, so review_material_request() is the only way to decide.
revoke all on public.material_requests from public, anon, authenticated;
grant select on public.material_requests to authenticated;
grant insert (id, org_id, site_id, material_id, quantity, note, requested_by)
  on public.material_requests to authenticated;

create policy material_requests_select on public.material_requests
  for select to authenticated
  using (public.has_site_access(site_id));

create policy material_requests_insert on public.material_requests
  for insert to authenticated
  with check (
    requested_by = auth.uid()
    and status = 'pending'
    and public.can_record_on_site(site_id)
  );

create trigger material_requests_audit
  after insert or update or delete on public.material_requests
  for each row execute function public.write_audit();

-- ------------------------------------------------- 3. review_material_request
-- Same shape as review_site(): one error for "no such request" and "not allowed", the row
-- locked while it is decided, and a repeat of the current decision does nothing.
create function public.review_material_request(p_request_id uuid, p_decision text, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid    uuid := auth.uid();
  v_site   uuid;
  v_status text;
  v_reason text := nullif(btrim(p_reason), '');
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_decision is null or p_decision not in ('approved', 'rejected') then
    raise exception 'decision must be approved or rejected' using errcode = '22023';
  end if;

  select r.site_id, r.status
    into v_site, v_status
    from public.material_requests r
   where r.id = p_request_id
     for update;

  if not found or not public.can_review_site(v_site) then
    raise exception 'not permitted to review this request' using errcode = '42501';
  end if;

  if v_status = p_decision then
    return;
  end if;
  if v_status <> 'pending' then
    raise exception 'a decided request cannot be changed' using errcode = '55000';
  end if;
  if p_decision = 'rejected' and (v_reason is null or char_length(v_reason) > 1000) then
    raise exception 'a rejection needs a reason of 1 to 1000 characters' using errcode = '22023';
  end if;

  update public.material_requests
     set status      = p_decision,
         reviewed_by = v_uid,
         reviewed_at = now(),
         reason      = case when p_decision = 'rejected' then v_reason end
   where id = p_request_id;
end;
$$;

revoke all on function public.review_material_request(uuid, text, text) from public, anon;
grant execute on function public.review_material_request(uuid, text, text) to authenticated;
