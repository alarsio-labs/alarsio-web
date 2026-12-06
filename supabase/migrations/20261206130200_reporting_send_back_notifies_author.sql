-- Daily Reporting: sending a report back tells its author (ADR-075).
-- Same function as 20261101100000, plus one notify_users call at the end. The text holds
-- no reason, name or site. A push that fails never stops the send-back.

create or replace function public.send_back_daily_report(p_report_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid     uuid := auth.uid();
  v_site_id uuid;
  v_status  text;
  v_author  uuid;
  v_reason  text := nullif(btrim(p_reason), '');
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  select r.site_id, r.status, r.author_id
    into v_site_id, v_status, v_author
    from public.daily_reports r
   where r.id = p_report_id
     for update;

  if not found
     or not public.can_review_site(v_site_id)
     or v_author = v_uid
     or v_status = 'draft' then
    raise exception 'not permitted to send this report back' using errcode = '42501';
  end if;

  if v_status = 'reviewed' then
    raise exception 'report % is reviewed and cannot be sent back', p_report_id using errcode = '55000';
  end if;

  if v_reason is null or char_length(v_reason) > 1000 then
    raise exception 'a send-back needs a reason of 1 to 1000 characters' using errcode = '22023';
  end if;

  if v_status = 'rejected' then
    return;
  end if;

  update public.daily_reports
     set status      = 'rejected',
         reviewed_at = now(),
         reviewed_by = v_uid,
         review_note = v_reason
   where id = p_report_id;

  perform public.notify_users(
    array[v_author],
    'Alarsio',
    'A report was sent back to you. · एक रिपोर्ट आपको वापस भेजी गई।',
    'report_sent_back');
end;
$$;
