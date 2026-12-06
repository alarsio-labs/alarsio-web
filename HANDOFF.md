# HANDOFF — 6 Dec 2026
Goal: post-MVP core features (Task02) and UX details (Task04). All work is local. Nothing is pushed.
Done (local branches): `feat/mobile-list-search`, `feat/web-list-search` (+ `-more`), `feat/web-profile`, `feat/mobile-change-password`, `feat/identity-google-sign-in` (ADR-074), `feat/identity-push-notifications` (ADR-075) with `feat/reporting-send-back-notifies` stacked on it, `feat/mobile-ux-details`, `docs/features-dec-2026`.
Not verified: SQL suites (Docker was off). Start Docker Desktop, then `npx pnpm@9.12.0 test:db` (identity_push_tokens, wages, daily_reports_send_back, data_export, audit_coverage).
Manual setup for Manish: `docs/google-sign-in-setup.md`, `docs/push-notifications-setup.md` (pg_net, Firebase, FCM key in EAS), then rebuild the APK (new native: expo-web-browser, expo-notifications, expo-haptics).
Handset test: `docs/audit/phone-test-checklist.md` S14.
Next step: Manish approves pushes and PRs. Order: search, profile, change password, Google, push, send-back (after push), UX, docs last. Fix the ADR number and index rows on merge.
Ask Nikhil: add a dismiss action to the sync conflict screen (SyncPanel). The screen exists already, so the old audit note is stale. He owns `sync/`.
Not started: haptics on report submit and check-in, web table keyboard focus, dark-mode ADR (dark mode already exists), web Hindi.
Do not stage: `docs/audit/*` files from other sessions, `docs/web-check-www-2026-12-03.json`.
Before each push: `git log origin/main..HEAD` and `git diff origin/main --stat`.
