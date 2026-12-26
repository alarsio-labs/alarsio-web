# A1 · Supervisor assign check and fix

```text
autopilot. Issue #463. Task A1: check and fix assigning a site to a supervisor. Follow the shared rules in docs/prompts/sitesetu-parity/00-README.md. Do not stop until it is merged, unless truly blocked.

Nikhil reported that assigning a site to a supervisor was not working.

Read: apps/web/src/app/(app)/sites/[id]/supervisors.tsx, apps/web/src/lib/sites/assignments.ts (eligibleMembers), assignSupervisor and removeSupervisor in apps/web/src/app/(app)/sites/actions.ts, assignmentErrorCode in apps/web/src/lib/messages.ts, the team invite and accept flow (apps/web/src/app/(app)/team), site_assignments policies (20261009170000), can_manage_sites, can_record_on_site (20261129110000_sites_approval.sql), and apps/mobile/src/sync/pull.ts.

Goal: an owner or project manager can always tell why a person cannot be assigned, and an assigned supervisor sees the site on the phone.
- First find every way assigning can fail (not joined yet, invite pending, wrong role, site pending approval or archived, already assigned) and write a test for each.
- Invited people who have not joined show as "Invite pending" in the site's supervisor list, with a clear message, not a raw error.
- The phone hides rejected sites and labels a pending site "Waiting for owner approval".
- Fix any real bug you find on the way.

Done when: tests cover each failure case and the happy path, and the web shows a clear message for each. Then write a 3-line reply for Nikhil in the PR description: what was wrong, what changed, and which APK he needs.
```
