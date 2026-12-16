# HANDOFF: Alarsio, Nikhil's work (16 Dec 2026)
**Goal:** build money control from the SiteSetu plan (#399): Office/Site cash tag, party ledger, payment requests, cash and requests on owner Today.
**Completed:** #376 quick material log (3 taps), #377 sync panel message, #399 SiteSetu plan, #400 diagnostic logs, #411 Expo SDK 58, #413 sync bug fixed (Android could not read the saved session: `fromCombined` needs bytes, not base64). A supervisor now sees sites on a new APK.
**Open PRs:** #378 this file. Close #412 (extra logs; #413 removed the logs it built on).
**Not yet checked:** one entry synced from the phone and seen by the owner on web. Live database migrations: the live DB was 11 behind the repo on 8 Dec; Manish runs `supabase db push --dry-run` first.
**Next step:** ADR-085 "Money control scope": send my part to Manish, short call with Manish and Anuradha to accept it. Anuradha confirms the `money-photos` bucket.
**Build plan after ADR-085 (one concern per PR):** 1 Office/Site tag on `cash_entries`; 2 parties + bills; 2b `money-photos` bucket; 3a payment requests; 3b owner "Mark paid"; 4 cash balance and pending requests on owner Today.
**Key files:** `docs/prompts/nikhil-party-ledger.md`, `docs/prompts/money-control-adr.md`, `supabase/migrations/20261128150000_cash_entries.sql`, `apps/mobile/src/cash/`.
**Commands:** `npx pnpm@9.12.0 --filter mobile test`, `npx pnpm@9.12.0 typecheck`, `lint`, `pnpm test:db` (run `docker info` first).
**Rules:** no GitHub write without approval of the exact command; stage files by name; no Claude attribution lines; plan before code.
