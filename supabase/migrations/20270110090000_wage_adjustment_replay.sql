-- A wage adjustment can be sent twice by a double tap or a retry (issue #543). The form sends
-- its own id, so the second insert hits the primary key instead of adding the money again.
grant insert (id) on public.wage_adjustments to authenticated;
