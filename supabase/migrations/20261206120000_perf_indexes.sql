-- TASK 01 (docs/audit/performance-2026-12.md, D2, D3, D5, D8): indexes for the paths that
-- read by date or by org alone. Plain btree indexes, no table or policy changes.
-- Each was found by reading the queries; none is measured on real data yet.

-- The phone pulls a date window with no site filter (D2).
create index attendance_entries_date_idx on public.attendance_entries (attendance_date);
create index worker_advances_paid_on_idx on public.worker_advances (paid_on);
create index cash_entries_entry_date_idx on public.cash_entries (entry_date);
create index daily_reports_author_date_idx on public.daily_reports (author_id, report_date);

-- Stock balances read kind and quantity for every row of a material (D3).
create index material_transactions_balance_idx
  on public.material_transactions (material_id) include (kind, quantity, occurred_on);

-- Owner export pages by id inside an org, and the purge deletes by age (D5).
create index audit_log_org_id_idx on public.audit_log (org_id, id);
create index audit_log_occurred_at_idx on public.audit_log (occurred_at);

-- Wage and advance totals filter by org and a paid_on range (D8).
create index worker_advances_org_paid_on_idx on public.worker_advances (org_id, paid_on);
