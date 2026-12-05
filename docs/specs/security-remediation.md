# TASK 03 security remediation

The owner accepted the scope and decisions on 5 December 2026. The three PRs land in order. Each has independent review, CI and targeted regression tests. Production migrations are listed under Needs Manish in the PR descriptions.

## PR 1 · Identity and database boundaries

- Identity keeps the four roles and opaque Auth UUID. An authenticated account deletion requires a current session for that UUID and a server-issued password authentication event from the past five minutes. There are no user ID arguments. A sole owner is refused. The phone requests a password and preflights the operation, removes the avatar through the owner's Storage connection, and finalizes only when the RPC confirms the file is absent. A failed removal gives a retry message. Deletion preserves operational ledgers and removes memberships, staff access, pending invite address/token, Auth phone, identifiable metadata, linked identities and credentials. All Auth sessions are invalidated together. Historical snapshot minimization and device file cleanup land in PRs 3 and 2 respectively.
- Invitation acceptance checks the verified email and may add a missing membership. It cannot change an existing role. Team role changes and removals revoke pending invites to that address for the organisation in the same transaction. A refused or stale acceptance changes no membership. Email/phone and avatar RLS are tested with an old access token after deletion.
- Apply the dashboard's rate limit at the SQL write boundary. Verify the existing adjustment constraint rejects non-finite values. Keep approved wage records. Match supervisor worker contact visibility to the phone's seven-day roster window. Attendance keeps its historical date checks through a Workforce invoker boolean over assignment rows. Mark-all uses active worker IDs from a Workforce read with a specific-site capture check. Owner, project manager, and accountant access follow the existing workforce rules.
- Web recovery is tied to recent OTP authentication and reports sign-out failures. Align local Auth password policy with the web and document hosted settings and smoke checks. The phone remains offline-first and keeps local sign-out available. Hosted settings are an owner verification item.

## PR 2 · Android data and release hardening

- Add SQLCipher to the existing Expo SQLite plugin configuration. Key material lives in SecureStore. Export into an encrypted destination while the old file remains intact. Verify all table counts and outbox contents/states, reopen the destination, and remove the original and sidecars only after verification. Make interrupted migration resumable without replay or data loss.
- Keep retained images in the encrypted Offline Sync database, with verification before removing legacy originals. Sign-out explicitly warns that unsent records on the device will be lost. Persist wipe intent, end the session, close the database, remove work files and clear the key. An interrupted wipe finishes before the next open. Keep settings that contain no work data.
- Apply the Android secure-window flag through Expo's native configuration and disable release cleartext. Patch cross-spawn within major 7. A major SDK change requires a separate explanation.

## PR 3 · Privacy and web hardening

- Audit, Retention & Guards owns minimized snapshots, historical redaction, purge jobs and evidence. Remove direct identifiers and round GPS while preserving the audit facts and the three-year minimum. Use the limits and owner confirmations in ADR-071. Independently verify external backups, mailbox and platform logs before publishing enforcement claims.
- Enforce worker consent at entry, keep role-scoped exports, align privacy copy with collection and processor behavior, and apply the affordable web security fixes from the audit. Low findings remain tracked in that report.
