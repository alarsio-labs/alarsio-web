# Phone follow-ups that touch `sync/` (for Nikhil)

From `docs/audit/android-gaps-2026-12.md`. No code was written in `apps/mobile/src/sync/`. Each item is small and stands alone.

## 1 · Dismiss a record that can never succeed (audit item 1)
**Problem.** A `conflict` with reason `locked`, or a `rejected` with `permission_denied` (the supervisor was unassigned), cannot be fixed by saving again. It stays in "needs attention" for ever and the count never clears.
**Proposal.** A "Dismiss" button on those rows only (`locked`, `permission_denied`, `invalid_state`), behind the two-tap confirm. It sets a new outbox status `dismissed`, which `countByStatus`, `listAttention` and `pruneSynced` treat like `synced` (kept 90 days, ADR-073, then deleted). Nothing is sent to the server; the server's version already wins. A dismissed row never re-queues.
**Needs.** A short ADR (new status, amends ADR-016), a device migration for the status check, `outbox.ts` and `SyncPanel.tsx`, tests for each reason and for "a retryable row has no Dismiss".

## 2 · Material request decision (audit item 6, ADR-063 R8)
**Problem.** The supervisor sees waiting, on the server or refused; never approved, rejected, or the manager's reason.
**Proposal.** A pull mirror `mirror_material_requests` for the author's own requests of the last 30 days, read under RLS from `material_requests` (or a small published view, if Materials prefers one), with `status` and `decision_reason`. `SiteMaterialsScreen` then shows the decision next to the outbox state. Like `mirror_report_status` (ADR-051), a row with no content is "not known".
**Needs.** An ADR, `pull.ts`, a device migration, a Materials view if wanted, and `movement.ts:202-214`.

## 3 · Battery (audit item 12g)
Not measured. Two timers run in `sync/`: the 60 s engine tick (`engine.ts:15, 217`) and the 5 s `SyncBar` count poll (`SyncBar.tsx`). Suggest: measure `batterystats` over a four-hour idle on a pilot phone first; if either shows, stop the `SyncBar` poll when the screen is not focused, and widen the tick when the outbox is empty and the app is in the background.

## Short notes (no spec yet)
- **Material "undo".** Today a wrong receipt is fixed by a typed adjustment with a reason. A prefilled "Correct this entry" adjustment (opposite quantity, reason required) would match what advances and cash already offer. Materials screen only, no sync change.
- **Low storage.** A failed save says "Could not save on this phone" with no cause. A free-space check before a save (warn under about 100 MB, a number to decide) would tell the supervisor why. Lives in `db/`.
