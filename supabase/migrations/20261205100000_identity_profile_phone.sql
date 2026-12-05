-- Identity & Access: a person can edit their own phone (ADR-068).
-- Owner: Ishant. No function: the existing profiles_update policy (own row only)
-- is the guard and profiles_audit already logs the change.
--
-- Same check as workers.phone. Optional: null means "not added".
-- Note: audit_log keeps old_data and new_data, so an old phone stays in audit rows for
-- the retention floor (ADR-012), the same exception ADR-066 D4 names for the name.

alter table public.profiles
  add column phone text
  check (phone is null or phone ~ '^[0-9+][0-9 ()-]{5,19}$');

grant update (full_name, phone) on public.profiles to authenticated;
