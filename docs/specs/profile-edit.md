# Spec: edit my name and phone, from the phone

**Status:** Accepted (recommended answer, Ishant to confirm). Decision record: ADR-068.
**Module:** Identity & Access (Ishant). The phone updates its own `profiles` row; no new function.

## What the person sees
- Profile shows **Name**, **Phone** (or "Not added") and email, then an **Edit** button. Today it shows the email only.
- Edit screen: Name (required, 1 to 120 characters) and Phone (optional, 6 to 20 characters: digits, `+`, spaces, `()` and `-`). **Save** and **Cancel**.
- The circle shows initials of the name, else of the email (the `Avatar` kit component).
- Offline: name and phone are not read, so Profile shows the email and a short note; Edit is disabled with "Connect to the internet to edit your profile."

## How it is stored
- Migration adds `profiles.phone text null` with the same check as `workers.phone`: `phone is null or phone ~ '^[0-9+][0-9 ()-]{5,19}$'`. The column grant becomes `update (full_name, phone)`.
- The existing `profiles_update` policy (own row only) is the guard. `profiles_audit` already logs the change. No function, no new table, no outbox.
- A blank phone is saved as `null`. Names are trimmed.

## What it must not do
- Show the phone to colleagues (a person only ever reads their own row).
- Queue the edit offline. It is not a site record.

## Tests (when built)
- SQL: own name and phone update works; another user's row is not updated (0 rows); a bad phone is refused; an empty name is refused; `anon` cannot update; `profiles_audit` writes a row.
- Phone: save, validation messages, offline disabled, failure toast, initials from the name; English and Hindi; light and dark; TalkBack reads each field label.
