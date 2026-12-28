-- worker_advance_lines: who entered each advance, for the site cash statement. Issue #471.
-- Owner: Nikhil. ARCHITECTURE rule 4.
--
-- Adds recorded_by at the end, so create or replace keeps the grants and the views over it.
-- Still security_invoker: whoever reads an advance reads who typed it.

create or replace view public.worker_advance_lines
with (security_invoker = true) as
select a.id,
       a.org_id,
       a.site_id,
       a.worker_id,
       a.paid_on,
       a.amount_paise,
       a.note,
       a.reverses_id,
       a.recorded_by
from public.worker_advances a;
