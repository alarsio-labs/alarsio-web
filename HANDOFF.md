# HANDOFF

**Goal:** Phase 4 site Cash book (#258, ADR-058). Spec is a draft; I used my own recommendations (advance = cash out, supervisor adds on own sites, "proposed, not a module").
**Completed:** Phases 1 to 3 and advances are merged. Cash book is two PRs, both open with CI green: #273 server, #274 phone (`feat/cash-book-phone`, device migrations 14 and 15). Also open: #271 (docs), #272 (advances read lines view), #277 (web security headers, Web Check Phase 1, branch `chore/web-security-headers`, CI green; preview is behind Vercel sign-in, so check headers on alarsio.com after merge).
**Next step:** 1) Anuradha reviews #271, #272, #273, #274, #277. 2) Merge #273 before #274. 3) Do not merge either until the team agrees a tenth module is allowed (CLAUDE.md says to stop and say so).
**Open decisions:** Team answers on #258; advances and Cash book as a tenth module; may a supervisor cancel an owner's advance.
**Not done:** no web Cash book screen, opening balance, bank or receipts; browser check of web pages; `docs/WEB-CHECK-PLAN.md` (untracked) Phase 1 is in #277, no box ticked until live and rescanned; Phases 2 to 5 wait; branch `docs/handoff-after-244` has 3 unpushed commits.
**Key files:** `apps/mobile/src/cash/`, `screens/SiteCashScreen.tsx`, `sync/pull.ts` (`cash_entries`), `db/migrations.ts` (v14, v15), `supabase/migrations/20261128150000_cash_entries.sql`.
**Commands:** `gh pr checks <n> --repo alarsio-labs/alarsio-web`; `PREFLIGHT_NO_FEATURE_TICK=1 bash scripts/preflight.sh` (slow, run in background).
**Rules:** No push or GitHub write without approval. Stage files by name. Never stage `AGENTS.md`, `apps/web/AGENTS.md` or `docs/WEB-CHECK-PLAN.md`. Local `main` is stale: diff against `origin/main`.
