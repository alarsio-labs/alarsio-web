-- Site cash book: an "Office" or "Site" tag on every entry (ADR-085, money control).
-- Owner: Nikhil. Plan: docs/prompts/nikhil-party-ledger.md.
--
-- A site entry is cash the site holds: it moves the site's box. An office entry is money
-- the office paid for the site: it stays in the book but does not move the box. The tag is
-- set when the entry is made and never changes; a mistake is cancelled by a reversal that
-- carries the same tag (rule 5).
--
-- Only the owner, or an accountant assigned to the site, may record an office entry, so no
-- new role. A supervisor's entries are always site entries. sync_cash_entries is not
-- touched: a phone never sends a tag, so its entries take the default, 'site'.
--
-- apply_cash_entry() gets one more input, p_source, with a default, so the existing
-- sync_cash_entries call and old callers still work. Postgres sees a new argument list as
-- a new function, so the old one is dropped first.

-- ---------------------------------------------------------------- column
alter table public.cash_entries
  add column source text not null default 'site' check (source in ('site', 'office'));

-- ------------------------------------------------------- cash_entry_matches
drop function public.cash_entry_matches(public.cash_entries, uuid, uuid, date, text, bigint, text, uuid);

-- Is this stored row exactly what the caller is sending again?
create function public.cash_entry_matches(
  p_row          public.cash_entries,
  p_uid          uuid,
  p_site_id      uuid,
  p_entry_date   date,
  p_category     text,
  p_amount_paise bigint,
  p_note         text,
  p_reverses_id  uuid,
  p_source       text
)
returns boolean
language sql
immutable
set search_path = public
as $$
  select p_row.recorded_by = p_uid
     and p_row.site_id = p_site_id
     and p_row.entry_date = p_entry_date
     and p_row.category = p_category
     and p_row.amount_paise = p_amount_paise
     and p_row.note is not distinct from p_note
     and p_row.reverses_id is not distinct from p_reverses_id
     and p_row.source = p_source;
$$;

revoke all on function public.cash_entry_matches(public.cash_entries, uuid, uuid, date, text, bigint, text, uuid, text)
  from public, anon, authenticated;

-- ----------------------------------------------------------- apply_cash_entry
drop function public.apply_cash_entry(uuid, uuid, date, text, bigint, text, uuid);

-- Body of 20261129100000_identity_site_scoped_roles.sql, plus p_source.
create function public.apply_cash_entry(
  p_id           uuid,
  p_site_id      uuid,
  p_entry_date   date,
  p_category     text,
  p_amount_paise bigint,
  p_note         text default null,
  p_reverses_id  uuid default null,
  p_source       text default 'site'
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid      uuid := auth.uid();
  v_note     text := nullif(btrim(p_note), '');
  v_org_id   uuid;
  v_status   text;
  v_existing public.cash_entries%rowtype;
  v_target   public.cash_entries%rowtype;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_id is null then
    raise exception 'a cash entry id is required' using errcode = '22023';
  end if;
  if p_source is null or p_source not in ('site', 'office') then
    raise exception 'source must be site or office' using errcode = '22023';
  end if;

  -- A replay of the caller's own record is answered before any permission check, so a
  -- phone that missed the answer still hears "done". Only the author's exact record
  -- matches, so it reveals nothing.
  select * into v_existing from public.cash_entries where id = p_id;
  if found and public.cash_entry_matches(v_existing, v_uid, p_site_id, p_entry_date,
                                         p_category, p_amount_paise, v_note, p_reverses_id, p_source) then
    return;
  end if;

  select d.org_id, d.status into v_org_id, v_status
    from public.site_directory d
   where d.id = p_site_id;
  if v_org_id is null
     or not ((public.can_view_wages(v_org_id) and public.has_site_access(p_site_id))
             or public.can_record_on_site(p_site_id)) then
    raise exception 'not permitted to record cash at this site' using errcode = '42501';
  end if;

  -- Money the office paid is recorded by the office: the owner, or an accountant of this site.
  if p_source = 'office'
     and not (public.can_view_wages(v_org_id) and public.has_site_access(p_site_id)) then
    raise exception 'only the owner or an accountant of this site can record an office entry'
      using errcode = '42501';
  end if;

  if v_existing.id is not null then
    raise exception 'cash entry % already exists with different content', p_id
      using errcode = '23505';
  end if;

  if v_status = 'archived' then
    raise exception 'site % is archived', p_site_id using errcode = '55000';
  end if;

  -- India is ahead of UTC, so the local "today" is at most UTC today + 1.
  if p_entry_date is null or p_entry_date > (now() at time zone 'utc')::date + 1 then
    raise exception 'entry_date is missing or in the future' using errcode = '22023';
  end if;

  if p_reverses_id is not null then
    -- A reversal cancels one entry of this site for its whole amount, on its day, in its
    -- category and with its tag. It cannot itself be cancelled.
    select * into v_target from public.cash_entries where id = p_reverses_id;
    if not found
       or v_target.site_id <> p_site_id
       or v_target.reverses_id is not null
       or v_target.entry_date <> p_entry_date
       or v_target.category <> p_category
       or v_target.amount_paise <> p_amount_paise
       or v_target.source <> p_source then
      raise exception 'cash entry % cannot be reversed this way', p_reverses_id
        using errcode = '23514';
    end if;
  end if;

  -- A second reversal of the same entry hits cash_entries_reverses_once (23505).
  insert into public.cash_entries
    (id, org_id, site_id, entry_date, category, amount_paise, note, reverses_id, source, recorded_by)
  values
    (p_id, v_org_id, p_site_id, p_entry_date, p_category, p_amount_paise, v_note, p_reverses_id, p_source, v_uid)
  on conflict (id) do nothing;

  if found then
    return;
  end if;

  -- Lost a race with the same id: a replay if it matches, a conflict if not.
  select * into v_existing from public.cash_entries where id = p_id;
  if not public.cash_entry_matches(v_existing, v_uid, p_site_id, p_entry_date,
                                   p_category, p_amount_paise, v_note, p_reverses_id, p_source) then
    raise exception 'cash entry % already exists with different content', p_id
      using errcode = '23505';
  end if;
end;
$$;

revoke all on function public.apply_cash_entry(uuid, uuid, date, text, bigint, text, uuid, text)
  from public, anon;
grant execute on function public.apply_cash_entry(uuid, uuid, date, text, bigint, text, uuid, text)
  to authenticated;

-- ----------------------------------------------------------------- views
-- The box counts site entries only. Same columns as before, so create or replace keeps
-- the grants and anything that reads them.

create or replace view public.cash_book_totals
with (security_invoker = true) as
with cash as (
  select e.org_id,
         e.site_id,
         date_trunc('month', e.entry_date)::date as month,
         sum(case when e.category = 'received'
                  then (case when e.reverses_id is null then e.amount_paise else -e.amount_paise end)
                  else 0 end)::bigint as in_paise,
         sum(case when e.category <> 'received'
                  then (case when e.reverses_id is null then e.amount_paise else -e.amount_paise end)
                  else 0 end)::bigint as out_paise
    from public.cash_entries e
   where e.source = 'site'
   group by e.org_id, e.site_id, date_trunc('month', e.entry_date)
),
adv as (
  select l.org_id,
         l.site_id,
         date_trunc('month', l.paid_on)::date as month,
         sum(case when l.reverses_id is null then l.amount_paise else -l.amount_paise end)::bigint
           as advances_paise
    from public.worker_advance_lines l
   group by l.org_id, l.site_id, date_trunc('month', l.paid_on)
)
select coalesce(c.org_id, a.org_id)     as org_id,
       coalesce(c.site_id, a.site_id)   as site_id,
       coalesce(c.month, a.month)       as month,
       coalesce(c.in_paise, 0)::bigint        as in_paise,
       coalesce(c.out_paise, 0)::bigint       as out_paise,
       coalesce(a.advances_paise, 0)::bigint  as advances_paise
  from cash c
  full join adv a on a.org_id = c.org_id and a.site_id = c.site_id and a.month = c.month;

create or replace view public.cash_book_days
with (security_invoker = true) as
with cash as (
  select e.org_id,
         e.site_id,
         e.entry_date as day,
         sum(case when e.category = 'received'
                  then (case when e.reverses_id is null then e.amount_paise else -e.amount_paise end)
                  else 0 end)::bigint as in_paise,
         sum(case when e.category <> 'received'
                  then (case when e.reverses_id is null then e.amount_paise else -e.amount_paise end)
                  else 0 end)::bigint as out_paise
    from public.cash_entries e
   where e.source = 'site'
   group by e.org_id, e.site_id, e.entry_date
),
adv as (
  select l.org_id,
         l.site_id,
         l.paid_on as day,
         sum(case when l.reverses_id is null then l.amount_paise else -l.amount_paise end)::bigint
           as advances_paise
    from public.worker_advance_lines l
   group by l.org_id, l.site_id, l.paid_on
)
select coalesce(c.org_id, a.org_id)     as org_id,
       coalesce(c.site_id, a.site_id)   as site_id,
       coalesce(c.day, a.day)           as day,
       coalesce(c.in_paise, 0)::bigint        as in_paise,
       coalesce(c.out_paise, 0)::bigint       as out_paise,
       coalesce(a.advances_paise, 0)::bigint  as advances_paise
  from cash c
  full join adv a on a.org_id = c.org_id and a.site_id = c.site_id and a.day = c.day;
