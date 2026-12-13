# Field speed audit: faster than WhatsApp (13 Dec 2026)

Goal: every daily job takes **3 taps or fewer from Today, offline**. Judged against one WhatsApp line.
Method: code read on `origin/main` (head `6f38bad`) plus the working tree, no handset. Every count is **not measured** on a phone.
**Updated 13 Dec after #379-#385.** Tap tables show "at audit" and "now". The sections after A and the ranking C keep the audit-time reasoning; C marks what shipped.
Tap rule: each touch counts, including focusing a field. Typing is listed apart. App opens on Today, so "open" = 0.

## 0 · State of the base

At audit time:
- **#376** (3-tap material quick log), **#377** (sync panel says "sign in again" when the server has no session) and **#378** (HANDOFF) were open.
- The phone sync fix (`fix/mobile-session-lost`) was not merged: uncommitted edits (`auth/app-auth.ts`, `lib/supabase.ts`, `sync/engine.ts`). The root cause of the 0.1.2 sync bug was still open (#377 body).
- Today (`screens/HomeScreen.tsx:274-276`) had per site: Check in, Register, Report. Plus one Materials button (`:204`). Cash and advances opened only from the check-in screen (`SiteAttendanceScreen.tsx:418-422`).
- Save was never pinned: every form ended inside a `ScrollView` (`ui/Screen.tsx:39`).

Now (13 Dec): #376, #379, #380, #381, #382, #383, #384 and #385 are merged. #377 and #378 are still open, and the sync fix is still uncommitted edits from another session. None of the new paths has been tried on a handset.
- Hindi: `hi.json` has every key of `en.json` (688). Web Hindi has gaps (see B).

## A · Tap count table

### Supervisor (phone)

| Job | Path at audit | Taps at audit | Taps now | Target 3 | Gap |
| :-- | :-- | :-- | :-- | :-- | :-- |
| Check in | Check in row, Check in (`SiteAttendanceScreen.tsx:407`); +Continue if location unknown | 2-3 | 2-3 | met | — |
| Mark all present | Register row, Mark everyone present (`DayRegisterScreen.tsx:310`); saves at once | 2 | **1** (#382, button on the Today card) | met | No bulk undo: fix per worker in the Register |
| Mark one absent | after the above: tap A on the worker (`:347`) | 3 | 3 | met | Finding the worker on a long list (search shows over 5 rows) |
| Daily report (minimum) | Report row, Work done field, Submit (`DailyReportScreen.tsx:413`); headcount is pre-filled | 3 + typing | 3 | met | Typing is the cost, not taps |
| Add photo | Report row, Take photo, camera shutter and confirm (system); draft auto-saves | 4 | 4 | 3 | Camera is outside our screen |
| Material used | Materials, site, Record, Used, qty field, Save (`SiteMaterialsScreen.tsx:252-312`) | **6** | **3** (#376). Opens on the last site; a "Same as last: 10 bag" chip fills the quantity (#383) | met | Not tried on a phone |
| Material received | Same, Received chip | **6** | **3** (same) | met | same |
| Cash spent | Check in row, Cash book, Add entry, category, amount, Save (`SiteCashScreen.tsx:213-261`) | **6** | **2** (#380: amount, Save; 3 to change the type) | met | "Same as last: ₹450" chip fills a repeat amount (typing gone) |
| Advance to a worker | Check in row, Advances, Record, worker, amount, Save (`SiteAdvancesScreen.tsx:195-243`) | **6** | **3** (#380: Advance, amount, Save) | met | Same |
| Request material | Materials, site, Request, qty, Send (`:254-348`) | 5 | 5 | 3 | **Hidden** unless `EXPO_PUBLIC_FLAG_MATERIAL_REQUESTS=1` (`config/flags.ts:15`) |

Defaults at audit: date = today everywhere. Nothing else was remembered.
Defaults now: the Today material card remembers the last site and offers the last quantity (#383). The Today cash card remembers the last site, type and worker (#380). The full forms (Cash book, Advances, Materials screens) remember nothing yet.
Offline: every row above saves to the phone first (outbox). The day slip and "Share today's summary" (#379) now hold material, cash, advances and the photo count too.
Save is pinned above the keyboard on the Cash, Advances, Materials and Daily report forms (#381).

### Project manager

Same phone, same four tabs and same Today as the supervisor (`auth/role.ts:31`, `app/(tabs)/_layout.tsx:14`). So the same counts.
**Review a supervisor's entry: not on the phone.** Web only: Reports (or Attendance) list, open the item, Review: about 3 clicks, online. A PM in the field cannot approve or send back from the phone. Gap: 0 phone paths.

### Owner (phone is read-only, web does the rest; ADR-050)

| Question | Path today | Taps / clicks | Gap |
| :-- | :-- | :-- | :-- |
| What happened today on all sites | Phone Home "Today across sites" (`WebHomeScreen.tsx:35`); web `/overview` | 0 (opens on it), online only | No yesterday beside today. No "last entry at". Offline shows an error (`:53`) |
| Who is absent | Web `/attendance`, filter site and day, open day. Overview shows only "Not started" per site | 4+ | No per-worker absent list anywhere |
| Cement used and left | Web `/materials`, site, table: balance and last 100 movements | 3 | Per site only, no total, "used today" must be read from rows |
| Cash spent this week | **No screen.** View `cash_book_totals` is monthly and nothing reads it. Only `/export` CSV | not possible in-app | New read needed (view grain) |

### Accountant (web only)

| Job | Path | Clicks | Gap |
| :-- | :-- | :-- | :-- |
| Wages for the week | `/wages`, New period (week, start date, create), open, Calculate | 5-6 | Fine for a weekly job |
| Lock a period | Same page, Lock period (`wages/[period]/page.tsx:191`); reopen is owner only | 1-2 | None |

### Setup, day 0 (owner, web)

| Step | Path | Gap |
| :-- | :-- | :-- |
| Create company | `/dashboard`, 3-step wizard (name, timezone, review) | English only |
| Create a site | `/sites/new` | English only |
| Add 10 workers | At audit: `/workers` Import was **CSV or XLSX file only**. **Now (#385):** a Paste box, one line per worker `name, phone`, tick consent, Add (3 taps). New workers only; a repeat paste adds again (ADR-082) | Not tried in a browser |
| Invite a supervisor | `/team`: email, role, Send. **Now (#384):** a "Send on WhatsApp" button beside Copy link (about 5 taps to 3). Link works once, 72 h, only for that email (ADR-065). Then assign to the site on the site page | The assign step is still separate |

## B · Three points of view

### Supervisor
1. Entry person: Check in, register, report are fine (2-3 taps). Cash and advance take 6 taps with the keyboard open; Save sits under the fold on a small screen. Offline works. Hindi labels exist. One hand is hard: the Save is at the bottom of a scroll, not at the thumb.
2. Owner: sees the site only if the supervisor files. A supervisor who skips the report leaves the owner blind. Would pay Rs 999 a site? Only if the owner sees the day without calling.
3. Pilot partner: will not open the app if WhatsApp is faster. What makes them open it: one place that also sends the day to the owner (summary text).

### Project manager
1. Entry person: same as supervisor. Cannot review on the phone, so reviews wait for a laptop.
2. Owner: expects the PM to catch gaps. Nothing shows a PM which site has no entry besides the web.
3. Pilot partner: needs a phone review path or a "needs your look" count to open the app daily.

### Owner
1. Entry person: does not enter much; a one-hand glance at Home is the whole job. Today across sites is online only and has no times.
2. Owner: sees today's report state per site. Cannot see absent names, cash this week, or whether data is fresh. Rs 999 a site: yes only after these three show.
3. Pilot partner: opens the app when something arrives in WhatsApp. Today nothing arrives, so no daily habit without a reminder.

### Accountant
1. Entry person: works on the web with mouse and keyboard; speed is not the problem.
2. Owner: trusts wages only if the approved attendance is complete; depends on supervisors.
3. Pilot partner: weekly use, no daily habit needed. Low risk.

## C · Top 10 changes, ranked by value and effort

| # | Change | Value | Effort | ADR? | Notes |
| :-- | :-- | :-- | :-- | :-- | :-- |
| 1 | **Partly done:** #376 merged. #377 and the session-lost fix still open. Land #376, #377 and the session-lost fix (needs root cause) | 5 | S | No | Unblocks the pilot. Material 6 taps to 3. Fix touches `sync/` file `engine.ts`: Nikhil must review |
| 2 | **Done (#379).** **Daily summary text** to WhatsApp via the Share sheet: per site, attendance, material used and received, cash, photo count, report state | 5 | S-M | Short ADR or spec note | Extends `attendance/day-slip.ts`. Reads device data only, no new table, no server. Gives the owner value without opening the app |
| 3 | **Done (#380).** **Quick cash and advance** cards on Today, like #376: 6 taps to 3 | 4 | M | No | Uses existing `saveEntry` and `saveAdvance`. Cash and advances are "proposed, not a module" (FEATURES). Ask Manish and Nikhil |
| 4 | **Done (#381).** **Pin Save** in a footer on all entry forms | 4 | S-M | No | One change in `ui/Screen.tsx` plus form screens. Thumb reach, keyboard cases (audit 12c) |
| 5 | **Done (#382), no undo.** **Mark all present** button on the Today card, tap absent after | 3 | S | No | 2 taps to 1. Calls the existing `markAllPresent` (Attendance, Manish). No confirm exists today: add undo |
| 6 | **Partly done (#383, #380, cash amount chip):** material site and quantity, cash type, worker and amount. Not yet: defaults on the full forms. **Smart defaults**: last material, unit, quantity, cash category, worker | 3 | S-M | No | Derive from the phone outbox. Avoid a new device table (Nikhil owns `db/`) |
| 7 | **Owner Today**: yesterday beside today, last entry time, absent names, cement left, cash this week | 4 | M-L | **Yes** | Last entry time and cash week need a view change (new migration). Cash view is Nikhil's. Read-only, published views |
| 8 | **Done (#384 invite, #385 paste, ADR-082).** **Day 0**: invite Share button (WhatsApp) and paste "name, phone" lines to add workers | 3 | M | Paste: **Yes** (parser) | Invite share needs no ADR. Paste must carry phone and consent (ADR-056, ADR-071), so names alone will not work |
| 9 | **Review on the phone** for a PM (approve or send back) | 3 | L | **Yes** | ADR-050 gates phone roles. A decision, not a quick fix |
| 10 | **One-line entry parser** ("cement 10 bag used") | 2 | M | **Yes** | Park until pilot data. See below |

Later, not in the ten: "no report by 7 pm" push. It needs a new notification type, a server schedule and an ADR on top of ADR-075.

Stop-and-ask check:
- **#3** builds on the cash book and advances, which FEATURES.md says are "not one of the nine modules until the team agrees". No new table or module is added. Please confirm this is acceptable.
- No other change reads as a tenth module. #2 and #7 only read existing data. #10 is a parser, not a table.

## Ideas judged

| Idea | Verdict | Why |
| :-- | :-- | :-- |
| One-line entry (parser) | **Defer** | After #376, material is 3 taps. Typing "cement 10 bag used" on a cheap keyboard, in Hindi or Hinglish, with spelling, is more effort than 3 taps, and a wrong parse is a trust risk. Attendance is already 2-3 taps. Revisit if the pilot shows typing is the pain |
| All present by default, tap absent | **Keep (partly built)** | Already works (2 taps). Add the Today shortcut (#5) |
| Smart defaults | **Keep** | No defaults exist except today's date (#6) |
| Fewer screens, pinned Save | **Keep** | One-site user already sees no site picker on Today. Cash, advances and materials still go through screens. Save is not pinned (#3, #4) |
| Owner value without opening the app (summary text) | **Keep, first** | Share API is in the APK and used once (`:316`). No server. This is the strongest answer to the mentor's point (#2) |
| Push at 7 pm | **Defer** | Needs push ADR and server work |
| Owner Today with yesterday, stale warning, low stock | **Keep, split** | "No entry from site X" and low stock already exist. Yesterday side by side, last entry time and cash week do not (#7) |
| Day 0 paste and WhatsApp invite | **Keep, adjusted** | Paste must carry phone and consent. Invite share is small (#8) |
| Streak or "last entry 2h ago" | **Keep "last entry" only, drop streak** | Last entry builds trust in fresh data. A streak has no audit support |

## Handset checks (for Manish, not done)

1. Install APK 0.1.2 on a 3 GB phone. Set Hindi and the largest allowed font.
2. As a supervisor on airplane mode: check in, mark all present, mark one absent, file a report with a photo, log material and cash. Count taps and note where Save hides behind the keyboard.
3. Turn data on and watch the sync line reach "All sent".
4. As an owner: open Home on data, then on airplane mode.

## Not verified

- No tap was run on a device. All counts come from code.
- Whether the sync bug (#377 root cause) is fixed on a real phone.
- Whether `daily_report_status` or another published view already carries a "last entry" time. Needs a check before spec #7.
