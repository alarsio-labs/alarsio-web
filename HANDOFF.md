# HANDOFF

**Goal:** Web Check fixes for alarsio.com (`docs/WEB-CHECK-PLAN.md`, untracked), and the last Labour Book gaps (#234).
**Completed:** Merged and live: #277 headers, #279 accessibility, #282 poster and video cache, #283 `content-visibility`, #284 CSP enforced, #285 `security.txt`, #289 "Month data may be old" line, #291 handoff. Labour Book phases 1 to 4 are merged. Web Check re-run on 2026-12-01: all security headers present. Signed-in console check done on 8 app pages: no CSP errors. `/sign-in` and `/sign-up` headers match the home page. Results saved in `docs/web-check-results-2026-11-29.txt` (untracked).
**Open:** Issue #290 (Manish): BigRock/Titan work W-11 to W-15, W-17, W-18, security contact, `security.txt` renewal before 2027-11-01.
**Next step:** 1) W-22: Web Check still scores accessibility 97 (colour contrast), local Lighthouse scores 100 five times. Get the element from `pagespeed.web.dev` (Mobile, Accessibility, Contrast). 2) After #290, re-scan and close W-35. 3) Optional: W-25, W-26, W-29, W-31.
**Open decisions:** Advances and Cash book as a tenth module is not recorded as approved. Phone balance line (needs a rate mirror and a device migration) and the image day slip are not built; ask the team.
**Not done:** no web Cash book screen; no real-device test; W-34 RLS and session test (needs test accounts); forgot password link problem is on hold (the reset email arrives, the link is the problem).
**Key files:** `apps/web/next.config.ts`, `apps/web/src/app/home.css`, `apps/web/src/app/landing.css`, `apps/web/src/app/auth/confirm/route.ts`.
**Commands:** `gh pr checks <n> --repo alarsio-labs/alarsio-web`; `PREFLIGHT_NO_FEATURE_TICK=1 bash scripts/preflight.sh` (slow, run in background).
**Rules:** No push or GitHub write without approval of the exact command. Stage files by name. Never stage `AGENTS.md`, `apps/web/AGENTS.md`, `docs/WEB-CHECK-PLAN.md` or `docs/web-check-results-2026-11-29.txt`. Local `main` is stale: diff against `origin/main`. Check the branch and that a PR is still open before every push.
