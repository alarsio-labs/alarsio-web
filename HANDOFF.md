# HANDOFF: Alarsio state (8 Dec 2026)
Goal: finish the Dec 2026 phone + website work; all of it so far is merged on `origin/main` (head e79b066, #373). No open PRs. Tree is clean.
Done on main: #355-358 haptics, pull-to-refresh, skeletons, motion rules; #359-360 web Hindi; #361-365 website (SEO, pricing, team/status, /hi pages, /resources); #366-370 Report a problem, leave guard, session-ended, update check, Wi-Fi-only photos; #371 owner read-only Today; #372-373 pilot 0.1.2 + download page.
Next step (code): PM Review area + owner lists/details + accountant view on phone (needs ADR first, ADR-050 gates phone roles); attendance history (PR 6 in docs/audit/android-gaps-2026-12.md); push tap-through to screens.
Waiting on Nikhil (sync/ or Materials): sync dismiss, material-request status mirror, Materials undo. Not built: low-storage and battery messages.
Next step (Manish, not code): install APK 0.1.2 and run S14 in docs/audit/phone-test-checklist.md; confirm production has all migrations (10 were missing in live-e2e-2026-12); Google sign-in + Firebase/push setup (docs/google-sign-in-setup.md, docs/push-notifications-setup.md); live-site speed check.
Website needs Manish: WhatsApp/phone number, Search Console, Google Business Profile, real proof, Hindi native review, Privacy+Terms lawyer review.
Docs to fix: ADR-034 is listed twice in docs/DECISIONS-INDEX.md. Newest ADR 081; newest migration 20261206130200.
Key files: docs/FEATURES.md (lines 437-461), docs/audit/android-gaps-2026-12.md, apps/mobile/src/app, apps/web/src/app/(site).
Rules: reviewers Nikhil04-ai + Anuradhatiwari01; no Claude attribution lines; stage files by name; one task per session.
Commands: `npx pnpm@9.12.0 typecheck`, `lint`, `test`, `preflight`; before push `git log origin/main..HEAD` and `git diff origin/main --stat`; merge `gh pr merge N --admin --merge`.
