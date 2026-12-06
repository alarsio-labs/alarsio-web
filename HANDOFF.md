# HANDOFF (6 Dec 2026)
**Goal:** finish Task01 follow-ups, then Task02 and Task04. Approved by Manish: do jobs 2-4 below, in order, one PR set each.
**Completed:** Task01 audit `docs/audit/performance-2026-12.md`. Merged: #336, #337, #338. Task03 done (#333-#335). Job 1 Sentry (ADR-072 Accepted) built on `feat/platform-sentry`, PR open.
**Next step:** job 2 below. Branch from updated `main`. Reviewers Nikhil04-ai, Anuradhatiwari01. No Co-Authored-By lines. Never stage `docs/audit/*` files you did not write.
2. **Mobile DB spec (M1-M4), spec only:** indexed `site_id` column on outbox, `(author_id, entity, seq)` index, prune rule for `synced` rows, `readToday` N+1 (`today/read-today.ts:32-43`). Write `docs/specs/`; wait for approval.
3. **Task02 core features:** Google sign-in, push, search/filter/sort, offline/sync, profile/settings. Audit first, plan mode, specs and ADRs before code.
4. **Task04 UX details:** audit first, scores 1-5, `docs/audit/ux-details-2026-12.md`.
**Key files:** `docs/audit/performance-2026-12.md`, `docs/DECISIONS.md`, `apps/web/src/lib/crash/`, `apps/mobile/src/lib/crash/`, `AGENTS.md`, `CLAUDE.md`.
**Commands:** `npx pnpm@9.12.0 turbo run typecheck lint test --filter=web` (or `mobile`); `PREFLIGHT_NO_FEATURE_TICK=1 npx pnpm@9.12.0 preflight` (needs Docker). Mobile tests time out under full parallel load: use `npx jest --maxWorkers=4` in `apps/mobile`.
**Open (Manish):** apply `20261206120000_perf_indexes.sql` in staging; create the Sentry account (EU, no IP storage), set `NEXT_PUBLIC_SENTRY_DSN` in Vercel and `EXPO_PUBLIC_SENTRY_DSN` in EAS, rebuild the APK; not measured: signed-in Lighthouse, Android bundle, cold start.
