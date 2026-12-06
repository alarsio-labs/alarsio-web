# UX details check, 6 Dec 2026

Checked against `docs/audit/ui-ux-2026-12.md` (written earlier, partly stale). Source read only. No handset or frame timings.

## Already fixed on main (audit finding is stale)

| Old finding | What the code does now |
| :-- | :-- |
| Failed read looks like "no work" (web) | Attendance and Reports build `readFailed` and show an error notice. Reports also words the empty row. `(app)/error.tsx` exists. |
| Today keeps stale cards, no refresh state (phone) | `HomeScreen` sets `readFailed`, shows `ReadFailed` with retry, and `RefreshControl` follows `refreshing`. |
| Phone tabs cover page bottom (web) | `console.css`: phone body padding is `80px + safe-area` at under 768px. |
| Small web targets | Buttons, tabs, fields and checkboxes are 44px. Phone buttons are 48px. |
| No dark mode | Web has a theme control in the account menu. Phone has `palettes.dark` and a System / Light / Dark choice in Settings. |
| Busy button loses its label | `Button` keeps the label and shows a spinner beside it. |

## Still open

| Item | Status |
| :-- | :-- |
| Haptics on save and mark | Fixed here: `ui/haptics.ts`, used by the register quick mark and Mark all present. |
| Press state on register quick marks | Fixed here: `quickPressed` (opacity 0.7). |
| Haptics on other saves (report submit, check-in) | Not done. Small follow-up. |
| 1.3x font and Hindi reflow at 360dp | Needs a handset. Added to the phone checklist. |
| Register mounts every worker card | Needs profiling on a real roster before any list change. |
| Android keyboard and Back in capture forms | Needs a handset. |
| Web: table scroll box has no keyboard focus target | Open. |
| Web: English only in the signed-in shell | Open. Separate decision. |

## New native module

`expo-haptics` is a native module. The next APK build must include it.
