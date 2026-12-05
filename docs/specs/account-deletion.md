# Spec: delete my account, from the phone

**Status:** Proposed, waiting for the owner's decision. No build yet. Decision record: ADR-066.
**Module:** Identity & Access (Ishant). Phone UI only calls the function; it writes no table.

## Why
A person can sign in on the phone but cannot leave. The privacy policy and the DPDP Act expect a way out. Google Play may also ask for an in-app path plus a web link for apps with accounts. We have no sign-up in the app (ADR-031), so Play may not require it; check before relying on it.

## What "delete" means here
The `auth.users` row is **not** removed. About 18 migrations point to it from ledger and history columns (`created_by`, `recorded_by`, `reviewed_by`, `uploaded_by` and more) with no cascade. Removing it would break append-only history (rule 5) or erase who did what. So deletion means: **the person loses access and their personal data is cleared. Their records stay, under a user id that no longer names anyone.**

| Cleared or ended | Stays |
| :-- | :-- |
| Every membership (access ends at once, by RLS) | Reports, attendance, cash and material entries they made |
| Open site assignments (closed, never deleted) | Audit rows, with their user id, for 3 years (ADR-012) |
| Profile name (replaced by "Deleted user") | Closed assignment rows |
| Sign-in: email scrambled, account blocked | Audit rows may still hold their old name until the floor passes |
| Open invites sent to their email (revoked) | |
| Profile picture file (if ADR-067 is built) | |

## Flow (Profile screen, all four roles)
1. Profile shows **Delete account** under Sign out. Offline it is disabled, with "Connect to the internet to delete your account." Deletion is never queued in the outbox: it is destructive and needs a live answer.
2. A screen lists the two columns above in plain words, English and Hindi. It warns about unsent records using the existing sign-out count (`signOutWarning`): they will be refused after deletion, so send first.
3. The person types their password again (open question 2), then confirms in a destructive `ConfirmDialog`.
4. The app calls `delete_my_account()`. On success it signs out the same way as sign-out (clears mirrors and the cached role) and shows the sign-in screen with a toast.
5. Failures show a toast and change nothing, because the function is one transaction:
   - Sole owner of an organisation: refused (`PT422`, ADR-059 G1). Text: "Make another person an owner on the web first."
   - Rate limit (`PT429`): "Try again later."
   - Anything else: "Could not delete. Nothing was changed."

## Database (a proposal, built only after the decision)
`delete_my_account()`, `SECURITY DEFINER`, no arguments: the caller is `auth.uid()`, so nobody can delete another person. No signed-in user gives `28000`. In one transaction:
1. `enforce_rate_limit('delete_account', 3, '1 hour')` (a new key; the function holds an allowlist, ADR-012, so this needs a migration).
2. Delete the caller's `memberships` rows. The last-owner guard and the assignment-closing trigger (ADR-059 G1, ADR-060 R3) already run.
3. Revoke open `invites` for the caller's email.
4. `update profiles set full_name = 'Deleted user' where id = auth.uid()` (the table allows 1 to 120 characters; the own-row update grant exists).
5. Scramble the email and block sign-in in `auth.users`. Statement to confirm on our Supabase version (open question 1).

Not touched: any ledger, `audit_log`, `workers` (a worker is a person on the roster, not an account), `sync_push`.

## Tests (when built)
- SQL: sole owner refused and nothing changed; two owners, one leaves; supervisor with open assignments (closed, history kept); second call after deletion gives `28000`; another user's id cannot be passed; rate limit; the deleted user cannot sign in; audit rows still present.
- Phone: button disabled offline; unsent warning; password wrong; sole-owner message; success signs out; English and Hindi; light and dark; TalkBack reads the destructive button.

## Open questions for the owner
1. How to block sign-in from SQL, with no service role (rule 2): scramble `auth.users.email` and set `banned_until`, or another way? Needs a check on our Supabase version.
2. Ask for the password again before deleting? Recommended yes (a stolen unlocked phone).
3. Sole owner: refuse (recommended), or delete the whole organisation? The second is a much bigger decision and is out of scope here.
4. Name the audit exception on the confirm screen and in the privacy policy (recommended), pending counsel (ADR-012).
5. Web page `alarsio.com/delete-account` with the same steps (needed if Play asks for a link). Web is a separate PR.
