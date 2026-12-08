# Android app: gap audit (8 Dec 2026)

Goal: a supervisor on a 3 GB phone with no signal does the whole site day alone, and the app feels finished.
Method: read the code under `apps/mobile/src`, the docs named in the task, and the older audits in `docs/audit/`
(read only). Newer facts win: several older findings are already fixed (dark mode, change password, Google
sign-in, push, search, haptics). Nothing here was run on a handset: **not measured** unless a test is named.

## 1 · What already exists (not a gap)

| Area | What the phone does today | Where |
| :-- | :-- | :-- |
| Tabs | Today, Sites, Reports, More. Owner and accountant get `WebHomeScreen` (ADR-050) | `app/(tabs)/_layout.tsx:14-51` |
| Check in/out | Offline, geofence estimate, reason when outside, day slip shared as text | `SiteAttendanceScreen.tsx:193-197, 312-316` |
| Register | P / ½ / A, overtime, note, mark all, correction on an approved day | `DayRegisterScreen.tsx:311, 378-383` |
| Worker month | Two months from a mirror, per-day edit | `WorkerMonthScreen.tsx:151-168` |
| Daily report | Draft autosave on leave/background, submit, "Sent back: note", resubmit with reason | `DailyReportScreen.tsx:187-220, 294` |
| Photos | Camera + gallery, 10 per report, 1600 px JPEG q0.7, upload retry with backoff | `photo-device.ts:18-55`, `photo.ts:13`, `photo-upload.ts:66-72` |
| Materials | Opening/receipt/usage/adjustment, estimate, material request (flag) | `SiteMaterialsScreen.tsx:250, 317-375` |
| Advances, cash | Save, and a reversal (cancel entry) with a two-tap confirm | `SiteAdvancesScreen.tsx:166`, `SiteCashScreen.tsx:158-161` |
| Sync | One status line, "needs attention" list with plain reasons, tap opens the record, Sync now, sync on save, pull-to-refresh | `SyncPanel.tsx:41-77`, `status-text.ts`, `attention-route.ts`, `outbox.ts:125` |
| Account | Profile, avatar, change password, delete account, Google, push switch, language, light/dark/system | `SettingsScreen.tsx`, ADR-066..075 |
| Support | Email + WhatsApp buttons, tutorial, version and build | `MoreScreen.tsx:33-40`, `SettingsScreen.tsx:135-136` |
| Safety | SQLCipher, secure session, Sentry with a scrubber, portrait lock, 1.4x font cap, pauses polling in background | ADR-070/072, `use-poll.ts:6-31`, `theme.ts:106` |
| i18n | 664 keys in en and hi, a test fails on a missing key or placeholder | `i18n/__tests__/i18n.test.ts:34-38` |

## 2 · The candidates, judged

Score: value 1-5 · effort S/M/L · risk · owner. "ADR" = needs one before code. "Nikhil" = touches `sync/`: spec only.

| # | Candidate | Verdict | Why, with file:line | Value | Effort | Risk | Owner |
| :-- | :-- | :-- | :-- | :-- | :-- | :-- | :-- |
| 1 | Sync "needs attention" | **Partial** | Plain reason, tap-to-open and Sync now exist (`SyncPanel.tsx:41-77`, `status-text.ts:34-56`). No **dismiss**: a `locked` conflict or `permission_denied` can never succeed, so "needs attention" stays for ever. Dismiss means a new outbox state (`sync/outbox.ts`) | 4 | M | Medium: hides a record the server never took | Nikhil (spec only) |
| 2 | Undo my last entry | **Partial** | Advances and cash: Done (reversal rows). Attendance: editable until approved, then a correction: Done. **Materials: no undo**; the ledger is append-only and the only fix is a hand-typed adjustment with a reason (`materials/kinds.ts:5`) | 3 | S | Low | Nikhil (Materials) |
| 3 | Workers on the phone | **Out of scope** | `workers_insert` needs `can_manage_sites` (`20261016120000_workforce_policies.sql:61-64`): a supervisor is refused. A new worker also needs a consent attestation (ADR-071) and an online check. Code is automatic (ADR-055). Web does it | — | — | High (consent, PII) | Manish |
| 4 | Attendance history | **Missing** | Check-in shows only today's visits (`SiteAttendanceScreen.tsx:174-178`); the register opens on today only (`attention-route.ts:19`); only a per-worker month exists. The data is already on the phone (outbox, 7-day approved mirror, 2-month entries mirror). Needs no sync change | 3 | M | Low | Manish |
| 5a | Report: sent-back note, camera, compression, retry, photo limit | **Done** | See section 1 | — | — | — | Anuradha |
| 5b | Report: **Wi-Fi only** for photo upload | **Missing** | `NetInfo` is used only for connected/not (`engine.ts:71-72`). A report photo is ~0.3-0.5 MB, up to 10 per report, on prepaid data | 3 | S-M | Low; photos wait longer, never block submit | Anuradha. ADR |
| 5c | Report: picker memory | **Partial** | `photo-device.ts:42` asks the gallery/camera for `quality: 1` before the resize, a full 12 MP JPEG on a 3 GB phone (older audit M10) | 3 | S | Low | Anuradha |
| 6 | Material request status + manager's note | **Missing** | The phone shows waiting / on server / refused (`materials/movement.ts:202-214`); ADR-063 R8 names the gap: a decision needs a new pull mirror in `sync/pull.ts` | 4 | M | Medium | Nikhil (spec only) |
| 7 | Read-only owner / PM / accountant views | **Decision** | PM already gets the full capture app. Owner and accountant are sent to the web on purpose (ADR-050 R1). The web works at phone width (`DESIGN.md` 2c) | 2 | L | A second UI to keep in step | Manish |
| 8 | App update check | **Missing** | No `expo-updates`, no version call. Users install by link and stay on an old build; the page already knows the current version (`apps/web/src/lib/site/download.ts:16`). Needs a tiny web route + phone check, no native module | 4 | M | Low | Manish. ADR |
| 9 | Report a problem | **Partial** | Email and WhatsApp buttons exist (`MoreScreen.tsx:33-40`) but send nothing about the phone. Add version, build, Android model and OS, sync counts and last sync note through the user's mail app. `Platform.constants` needs no native module | 3 | S | Low if the body is fixed fields only | Manish. ADR |
| 10a | App lock / PIN | **Out of scope now** | Biometric is blocked on purpose (`app.json:34`). A PIN is a decision: a forgotten PIN means sign-out, and sign-out wipes unsent work (ADR-070, `app-auth.ts:51-54`), which breaks offline-first | 2 | L | High (lock-out loses records) | Manish. ADR |
| 10b | Session expired | **Partial** | Offline keeps the session (`auth-client.ts:82-90`). If the server refuses the refresh, the user lands on Sign in with no word (`app/_layout.tsx:96-108`; no "expired" key in `en.json`). Unsent rows stay under ADR-020; the PR proves that with a test | 3 | S | Low | Manish |
| 11 | Share a day summary | **Partial** | The attendance slip is already shared as text through the system share sheet (`SiteAttendanceScreen.tsx:312-316`). This is not WhatsApp/SMS sending. A fuller summary adds little | 2 | S | Low | Manish |
| 12a | Hindi at 360 dp, 1.3x font | **Not measured** | Cap is 1.4x (`theme.ts:106`), rows use `minHeight`; no handset run (checklist 14.8). Steps in section 4 | — | — | — | Manish |
| 12b | Landscape / tablet | **Done by design** | `app.json:7` portrait. Phone-only app | — | — | — | — |
| 12c | Keyboard covers Save | **Not measured** | `ui/Screen.tsx:37` uses `behavior: undefined` on Android and relies on the window resizing; `app.json` has no `softwareKeyboardLayoutMode`. Handset check | — | — | — | Manish |
| 12d | Back with an edited form | **Missing** | No `BackHandler`/`usePreventRemove` in `src` outside tests. The report autosaves (`DailyReportScreen.tsx:187-220`); the cash, advance, material and request forms, and the register note, lose typed text on Back | 4 | S-M | Low | Nikhil (cash, advances, materials), Manish |
| 12e | Empty and error states | **Done enough** | `EmptyState`, `ErrorState`, `LoadFailed`, `Skeleton` exist; four site lists may still show plain text while loading (older audit, unchecked) | 2 | S | Low | Manish |
| 12f | Low storage | **Missing** | A failed save says "Could not save on this phone" with no cause (`en.json:51, 671`). No free-space check. Needs a threshold decision | 3 | S | Low | Nikhil (db) |
| 12g | Battery | **Partial** | Screen polls stop in the background (`use-poll.ts:6-31`). The 60 s engine tick (`engine.ts:15, 217`) and the 5 s `SyncBar` poll are in `sync/`, and not measured | 3 | S | Low | Nikhil (spec only) |
| 13a | Phone-test checklist S7-S14 never run | **Process** | `docs/audit/phone-test-checklist.md`: no results. Not a feature, but every item below depends on it | 5 | — | — | Manish |
| 13b | Production is missing migrations | **Process** | `live-e2e-2026-12.md` lists 10 missing on prod, including `cash_entries`, `material_requests`. Check before the next APK | 5 | — | — | Manish |

## 3 · Ranked plan

Order is value over effort, small first, and keeps diffs inside one feature.

| PR | Branch | Item | Size | Reviewer beyond Nikhil and Anuradha |
| :-- | :-- | :-- | :-- | :-- |
| 1 | `feat/mobile-report-problem` | 9 | S | — |
| 2 | `feat/mobile-leave-guard` | 12d | S-M | Nikhil looks hardest (cash, advances, materials screens) |
| 3 | `feat/mobile-session-ended` | 10b | S | — |
| 4 | `feat/mobile-update-check` | 8 | M | web route needs a Vercel deploy |
| 5 | `feat/mobile-photo-wifi-only` | 5b, 5c | S-M | Anuradha |
| 6 | `feat/mobile-attendance-history` | 4 | M | — |

Not built, with the reason:

- **1, 6** need `sync/`: a spec and a short note for Nikhil go into `docs/specs/` (and the PR bodies).
- **2** (material undo), **12f**, **12g**: small notes for Nikhil, no code now.
- **3, 7, 10a, 11**: out of scope or a decision (section above).
- **12a, 12c, 13a, 13b**: handset or deploy work for Manish.

New native module: **none planned** in any of the six PRs (`NetInfo`, `Platform.constants`, `expo-constants`,
`Linking`, `Share` are already in the APK). Even so, a new APK is needed for any phone to get the changes.

## 4 · Handset steps (not measured)

1. Install the new APK on a 3 GB phone. Set the font to the largest size under 1.4x and the language to Hindi.
2. Open Today, Check in, Register, Report, Materials, Cash: look for clipped Hindi at 360 dp and a Save button the keyboard covers.
3. Turn on airplane mode, mark three workers, file a report with two photos, then turn it off and watch the status line reach "All sent".
4. Then run `phone-test-checklist.md` S7-S14 and record each result there.
