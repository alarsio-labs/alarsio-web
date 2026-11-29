# HANDOFF

**Goal:** Labour Book-style features (#234) are done. Now the Web Check fixes for alarsio.com (`docs/WEB-CHECK-PLAN.md`, untracked).
**Completed:** Merged on 2026-11-28: Cash book server #273 and phone #274 (device migrations 14 and 15), docs #271, web security headers #277 (live on www.alarsio.com: CSP report-only, nosniff, X-Frame-Options, Referrer-Policy, Permissions-Policy, COOP).
**Open PRs (CI green):** #272 (advances read lines view), #279 (landing accessibility, Web Check Phase 3, W-20 to W-23).
**Next step:** 1) Anuradha reviews #272 and #279. 2) After #279 merges, re-run Web Check and save the JSON next to the plan. 3) Watch for CSP reports, then enforce the CSP in a new PR. 4) Phase 4 speed (W-24 to W-31) is next code work.
**Open decisions:** The Cash book went in as a tenth module, but the team's answer is not recorded: confirm it. May a supervisor cancel an owner's advance. Answers on #258.
**Not done:** W-11 to W-13 (BigRock and Titan dashboards; the user does them later); W-06 HSTS `includeSubDomains`; no plan box ticked until rescanned; a render test for the heatmap (web `react` 19.2.3 and `react-dom` 19.2.9 do not match locally); no web Cash book screen; branch `docs/handoff-after-244` has 3 unpushed commits.
**Key files:** `apps/web/next.config.ts`; `apps/web/src/components/landing/season-heatmap.tsx`, `home.css`, `landing.css`; `apps/mobile/src/cash/`.
**Commands:** `gh pr checks <n> --repo alarsio-labs/alarsio-web`; `PREFLIGHT_NO_FEATURE_TICK=1 bash scripts/preflight.sh` (slow, run in background).
**Rules:** No push or GitHub write without approval of the exact command. Stage files by name. Never stage `AGENTS.md`, `apps/web/AGENTS.md` or `docs/WEB-CHECK-PLAN.md`. Local `main` is stale: diff against `origin/main`. Check the branch and that a PR is still open before every push.
