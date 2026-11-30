# HANDOFF

**Goal:** Web Check fixes for alarsio.com (`docs/WEB-CHECK-PLAN.md`, untracked), and the last Labour Book gaps (#234).
**Completed:** Merged and live: #277 headers, #279 accessibility, #282 WebP poster and video cache, #283 `content-visibility`, #284 CSP enforced in production, #285 `security.txt`. Labour Book phases 1 to 4 are merged (worker month, advances, text day slip, Cash book).
**Open:** PR #289 (`feat/month-stale-line`, "Month data may be old" line on the phone, CI green, needs Anuradha's review). Issue #290: manual steps for Manish (BigRock, Titan, live-site checks).
**Next step:** 1) Anuradha reviews #289. 2) Someone runs the signed-in console check on www.alarsio.com, then Web Check; save the JSON next to the plan and I tick only proven rows. 3) Forgot password is on hold: the reset email arrives, the link is the problem; need how the link starts and which page opens.
**Open decisions:** Advances and Cash book as a tenth module is not recorded as approved. Phone balance line (needs a rate mirror and a device migration) and the image day slip are not built; ask the team.
**Not done:** no web Cash book screen; W-24, W-27, W-28, W-30 "no change needed" not yet written in the plan; branch `docs/handoff-after-244` has 3 unpushed commits.
**Key files:** `apps/web/next.config.ts`, `apps/mobile/src/attendance/month-store.ts`, `screens/WorkerMonthScreen.tsx`, `apps/web/src/app/(auth)/actions.ts`.
**Commands:** `gh pr checks <n> --repo alarsio-labs/alarsio-web`; `PREFLIGHT_NO_FEATURE_TICK=1 bash scripts/preflight.sh` (slow, run in background).
**Rules:** No push or GitHub write without approval of the exact command. Stage files by name. Never stage `AGENTS.md`, `apps/web/AGENTS.md` or `docs/WEB-CHECK-PLAN.md`. Local `main` is stale: diff against `origin/main`. Check the branch and that a PR is still open before every push.
