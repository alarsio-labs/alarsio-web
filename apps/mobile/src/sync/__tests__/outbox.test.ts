import type { DeviceDb } from '../../db/device-db';
import { deviceMigrations } from '../../db/migrations';
import { prepareDeviceDb } from '../../db/prepare-device-db';
import { readUserVersion } from '../../db/run-migrations';
import { openTestDeviceDb } from '../../db/test-support/sqljs-device-db';
import type { SyncResultRow } from '../entities';
import {
  applyVerdicts,
  backoffMs,
  claimBatch,
  countByStatus,
  countUnsent,
  listAttention,
  listRecords,
  enqueue,
  getStatus,
  MAX_BATCH,
  newRecordId,
  pruneSynced,
  recoverInterrupted,
  releaseBatch,
  retryFailedNow,
  returnBatch,
  type NewOutboxEntry,
} from '../outbox';
import { setActiveSync } from '../request-sync';

// Jest hoists jest.mock above the imports.
// jest-expo stubs native modules, so expo-crypto's randomUUID returns undefined
// here. A counter stands in: this checks that newRecordId hands back a fresh
// uuid-shaped id each call. The real generator is checked on a phone.
jest.mock('expo-crypto', () => {
  let n = 0;
  return {
    randomUUID: () => `aaaaaaaa-0000-4000-8000-${String((n += 1)).padStart(12, '0')}`,
  };
});

const T0 = new Date('2026-10-20T08:00:00.000Z');
const at = (seconds: number) => new Date(T0.getTime() + seconds * 1000);

const USER_A = '11111111-0000-4000-8000-00000000000a';
const USER_B = '22222222-0000-4000-8000-00000000000b';
const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const entry = (n: number, payload: Record<string, unknown> = { qty: n }): NewOutboxEntry => ({
  entity: 'material_transactions',
  recordId: ID(n),
  authorId: USER_A,
  payload,
});
const verdict = (n: number, v: SyncResultRow['verdict'], reason: string | null = null): SyncResultRow => ({
  entity: 'material_transactions',
  record_id: ID(n),
  verdict: v,
  reason,
});

interface Row {
  seq: number;
  record_id: string;
  payload: string;
  status: string;
  reason: string | null;
  attempts: number;
  next_attempt_at: string | null;
  dirty: number;
}

async function rows(db: DeviceDb): Promise<Row[]> {
  return db.all<Row>(
    'select seq, record_id, payload, status, reason, attempts, next_attempt_at, dirty from outbox order by seq',
  );
}

async function row(db: DeviceDb, n: number): Promise<Row | undefined> {
  return (await rows(db)).find((r) => r.record_id === ID(n));
}

describe('outbox', () => {
  let db: DeviceDb;

  beforeEach(async () => {
    db = await openTestDeviceDb();
    await prepareDeviceDb(db, deviceMigrations);
  });

  describe('migration 1', () => {
    it('brings the device database to the latest version, with an empty outbox', async () => {
      expect(await readUserVersion(db)).toBe(deviceMigrations.length);
      expect(await rows(db)).toEqual([]);
    });

    it('refuses a bad entity, status or payload at the table, whatever the code does', async () => {
      const insert = (entity: string, payload: string, status = 'pending') =>
        db.run(
          `insert into outbox (entity, record_id, payload, status, created_at, updated_at)
           values (?, ?, ?, ?, 'x', 'x')`,
          [entity, ID(1), payload, status],
        );
      await expect(insert('punch_list', '{}')).rejects.toThrow(/CHECK/);
      await expect(insert('daily_reports', '[1]')).rejects.toThrow(/CHECK/);
      await expect(insert('daily_reports', 'not json')).rejects.toThrow(/CHECK/);
      await expect(insert('daily_reports', '{}', 'submitted')).rejects.toThrow(/CHECK/);
      expect(await rows(db)).toEqual([]);
    });
  });

  describe('enqueue', () => {
    it('asks the running engine to sync after a save, but not when the save is refused', async () => {
      const requestSync = jest.fn();
      setActiveSync({ requestSync, retryNow: jest.fn() });
      try {
        await enqueue(db, entry(1), T0);
        expect(requestSync).toHaveBeenCalledTimes(1);

        await expect(enqueue(db, { ...entry(2), recordId: 'not-a-uuid' }, T0)).rejects.toThrow();
        expect(requestSync).toHaveBeenCalledTimes(1);
      } finally {
        setActiveSync(null);
      }
    });

    it('queues a new record as pending, in capture order', async () => {
      await enqueue(db, entry(1), T0);
      await enqueue(db, entry(2), T0);

      const all = await rows(db);
      expect(all.map((r) => [r.record_id, r.status])).toEqual([
        [ID(1), 'pending'],
        [ID(2), 'pending'],
      ]);
      expect(all[0]!.seq).toBeLessThan(all[1]!.seq);
    });

    it('keeps one row per record: a second save takes the new payload and keeps its place', async () => {
      await enqueue(db, entry(1, { qty: 1 }), T0);
      await enqueue(db, entry(2), T0);
      const seqBefore = (await row(db, 1))!.seq;

      await enqueue(db, entry(1, { qty: 5 }), at(10));

      const all = await rows(db);
      expect(all).toHaveLength(2);
      expect((await row(db, 1))!.seq).toBe(seqBefore);
      expect(JSON.parse((await row(db, 1))!.payload)).toEqual({ qty: 5, saved_on: '2026-10-20' });
      expect(all.map((r) => r.record_id)).toEqual([ID(1), ID(2)]);
    });

    it('stamps the India day of the save on the records the server can refuse as back-dated (ADR-085)', async () => {
      const stamped = ['attendance_days', 'attendance_entries', 'attendance_corrections', 'cash_entries', 'worker_advances', 'material_transactions', 'party_entries'] as const;
      for (const [n, entity] of stamped.entries()) {
        await enqueue(db, { ...entry(n + 1, { site_id: null }), entity }, T0);
      }
      await enqueue(db, { ...entry(9, { site_id: null }), entity: 'daily_reports' }, T0);

      const all = await rows(db);
      expect(all.slice(0, stamped.length).map((r) => JSON.parse(r.payload).saved_on)).toEqual(Array(stamped.length).fill('2026-10-20'));
      expect(JSON.parse(all[stamped.length]!.payload)).not.toHaveProperty('saved_on');
    });

    it('stamps the day of the latest save, in India time, and takes a later save over an earlier one', async () => {
      const lateEvening = new Date('2026-10-20T19:00:00.000Z'); // 00:30 IST on the 21st
      await enqueue(db, entry(1, { qty: 1 }), T0);
      expect(JSON.parse((await row(db, 1))!.payload).saved_on).toBe('2026-10-20');
      await enqueue(db, entry(1, { qty: 1 }), lateEvening);
      expect(JSON.parse((await row(db, 1))!.payload).saved_on).toBe('2026-10-21');
    });

    it('replaces a saved_on a caller passes in: the phone decides, not the screen', async () => {
      await enqueue(db, entry(1, { qty: 1, saved_on: '2020-01-01' }), T0);
      expect(JSON.parse((await row(db, 1))!.payload).saved_on).toBe('2026-10-20');
    });

    it('treats an upper-case id as the same record', async () => {
      await enqueue(db, entry(1), T0);
      await enqueue(db, { ...entry(1), recordId: ID(1).toUpperCase() }, T0);
      expect(await rows(db)).toHaveLength(1);
    });

    it('refuses an unknown entity, a bad record or author id, or a non-object payload, and writes nothing', async () => {
      const bad: unknown[] = [
        { ...entry(1), entity: 'punch_list' },
        { ...entry(1), recordId: 'not-a-uuid' },
        { ...entry(1), payload: [1, 2] },
        { ...entry(1), payload: null },
        { ...entry(1), authorId: 'not-a-uuid' },
        { ...entry(1), authorId: undefined },
      ];
      for (const e of bad) {
        await expect(enqueue(db, e as NewOutboxEntry, T0)).rejects.toThrow();
      }
      expect(await rows(db)).toEqual([]);
    });

    it('puts a rejected record back to pending when it is saved again, with retries reset', async () => {
      await enqueue(db, entry(1), T0);
      await claimBatch(db, USER_A, T0);
      await applyVerdicts(db, [verdict(1, 'rejected', 'invalid_input')], T0);

      await enqueue(db, entry(1, { qty: 2 }), at(5));

      expect(await row(db, 1)).toMatchObject({ status: 'pending', reason: null, attempts: 0, dirty: 0 });
    });
  });

  describe('claimBatch', () => {
    it('claims oldest first, marks them syncing, and caps the batch at 100', async () => {
      for (let n = 1; n <= MAX_BATCH + 5; n += 1) await enqueue(db, entry(n), T0);

      const first = await claimBatch(db, USER_A, T0);
      expect(first).toHaveLength(MAX_BATCH);
      expect(first[0]).toEqual({ entity: 'material_transactions', recordId: ID(1), payload: { qty: 1, saved_on: '2026-10-20' } });
      expect(first[MAX_BATCH - 1]!.recordId).toBe(ID(MAX_BATCH));
      expect((await countByStatus(db)).syncing).toBe(MAX_BATCH);

      const second = await claimBatch(db, USER_A, T0);
      expect(second.map((e) => e.recordId)).toEqual([ID(101), ID(102), ID(103), ID(104), ID(105)]);
    });

    it('skips syncing, synced, conflict and rejected rows, and failed rows that are not due', async () => {
      for (let n = 1; n <= 5; n += 1) await enqueue(db, entry(n), T0);
      await claimBatch(db, USER_A, T0);
      await applyVerdicts(
        db,
        [
          verdict(1, 'accepted'),
          verdict(2, 'conflict', 'locked'),
          verdict(3, 'rejected', 'invalid_input'),
          verdict(4, 'retryable_error', 'busy'),
        ],
        T0,
      );
      // 5 is still syncing.

      expect(await claimBatch(db, USER_A, at(1))).toEqual([]);
      const due = await claimBatch(db, USER_A, at(30));
      expect(due.map((e) => e.recordId)).toEqual([ID(4)]);
    });
  });

  describe('applyVerdicts', () => {
    it('turns each verdict into its status', async () => {
      for (let n = 1; n <= 4; n += 1) await enqueue(db, entry(n), T0);
      await claimBatch(db, USER_A, T0);

      await applyVerdicts(
        db,
        [
          verdict(1, 'accepted'),
          verdict(2, 'conflict', 'locked'),
          verdict(3, 'rejected', 'permission_denied'),
          verdict(4, 'retryable_error', 'missing_parent'),
        ],
        T0,
      );

      expect(await row(db, 1)).toMatchObject({ status: 'synced', reason: null, attempts: 0 });
      expect(await row(db, 2)).toMatchObject({ status: 'conflict', reason: 'locked' });
      expect(await row(db, 3)).toMatchObject({ status: 'rejected', reason: 'permission_denied' });
      expect(await row(db, 4)).toMatchObject({
        status: 'failed',
        reason: 'missing_parent',
        attempts: 1,
        next_attempt_at: at(30).toISOString(),
      });
    });

    it('only an accepted verdict makes a record synced', async () => {
      await enqueue(db, entry(1), T0);
      expect(await getStatus(db, 'material_transactions', ID(1))).toEqual({ status: 'pending', reason: null });
      await claimBatch(db, USER_A, T0);
      expect((await getStatus(db, 'material_transactions', ID(1)))!.status).toBe('syncing');
      await applyVerdicts(db, [verdict(1, 'accepted')], T0);
      expect((await getStatus(db, 'material_transactions', ID(1)))!.status).toBe('synced');
    });

    it('backs off 30 s, 60 s, 120 s … and never waits more than 30 minutes', async () => {
      expect([1, 2, 3, 4].map(backoffMs)).toEqual([30_000, 60_000, 120_000, 240_000]);
      expect(backoffMs(7)).toBe(30 * 60_000);
      expect(backoffMs(50)).toBe(30 * 60_000);

      await enqueue(db, entry(1), T0);
      let now = T0;
      for (let attempt = 1; attempt <= 3; attempt += 1) {
        await claimBatch(db, USER_A, now);
        await applyVerdicts(db, [verdict(1, 'retryable_error', 'busy')], now);
        const r = (await row(db, 1))!;
        expect(r.attempts).toBe(attempt);
        expect(r.next_attempt_at).toBe(new Date(now.getTime() + backoffMs(attempt)).toISOString());
        now = new Date(r.next_attempt_at!);
      }
    });

    it('keeps an edit made during the push: the record goes back to pending with the new payload', async () => {
      await enqueue(db, entry(1, { status: 'draft' }), T0);
      await claimBatch(db, USER_A, T0);

      await enqueue(db, entry(1, { status: 'submitted' }), at(1));
      expect(await row(db, 1)).toMatchObject({ status: 'syncing', dirty: 1 });

      await applyVerdicts(db, [verdict(1, 'accepted')], at(2));

      expect(await row(db, 1)).toMatchObject({ status: 'pending', dirty: 0 });
      const next = await claimBatch(db, USER_A, at(3));
      expect(next).toEqual([
        { entity: 'material_transactions', recordId: ID(1), payload: { status: 'submitted', saved_on: '2026-10-20' } },
      ]);
    });

    it('requeues a dirty record whatever the verdict, so the newer edit is still sent', async () => {
      await enqueue(db, entry(1), T0);
      await claimBatch(db, USER_A, T0);
      await enqueue(db, entry(1, { qty: 9 }), at(1));

      await applyVerdicts(db, [verdict(1, 'rejected', 'invalid_input')], at(2));

      expect(await row(db, 1)).toMatchObject({ status: 'pending', reason: null, dirty: 0 });
    });

    it('ignores results for records that are not syncing, or that it has never seen', async () => {
      await enqueue(db, entry(1), T0);
      await applyVerdicts(db, [verdict(1, 'accepted'), verdict(99, 'accepted')], T0);

      expect(await row(db, 1)).toMatchObject({ status: 'pending' });
      expect(await rows(db)).toHaveLength(1);
    });
  });

  describe('releaseBatch', () => {
    it("fails the batch's syncing records with a backoff when the whole push failed", async () => {
      await enqueue(db, entry(1), T0);
      await enqueue(db, entry(2), T0);
      const batch = await claimBatch(db, USER_A, T0);
      await enqueue(db, entry(2, { qty: 22 }), at(1)); // edited during the push

      await releaseBatch(db, batch, 'network', at(2));

      expect(await row(db, 1)).toMatchObject({
        status: 'failed',
        reason: 'network',
        attempts: 1,
        next_attempt_at: at(32).toISOString(),
      });
      expect(await row(db, 2)).toMatchObject({ status: 'pending', dirty: 0 });
    });

    it("leaves another batch's syncing records alone (#56)", async () => {
      await enqueue(db, entry(1), T0);
      const mine = await claimBatch(db, USER_A, T0);
      await enqueue(db, entry(2), T0);
      await claimBatch(db, USER_A, T0); // a second run's batch, still in flight

      await releaseBatch(db, mine, 'no_result', at(1));

      expect(await row(db, 1)).toMatchObject({ status: 'failed', reason: 'no_result' });
      expect(await row(db, 2)).toMatchObject({ status: 'syncing', attempts: 0 });
    });
  });

  describe('returnBatch', () => {
    it('puts only its own syncing records back to pending, with no retry penalty', async () => {
      await enqueue(db, entry(1), T0);
      const first = await claimBatch(db, USER_A, T0);
      await applyVerdicts(db, [verdict(1, 'retryable_error', 'busy')], T0);
      const retried = await claimBatch(db, USER_A, at(31)); // record 1 again, attempts 1
      expect(retried).toEqual(first);
      await enqueue(db, entry(2), at(31));
      await claimBatch(db, USER_A, at(31)); // another run's batch

      await returnBatch(db, retried, at(32));

      expect(await row(db, 1)).toMatchObject({ status: 'pending', attempts: 1, dirty: 0 });
      expect(await row(db, 2)).toMatchObject({ status: 'syncing' });
    });
  });

  describe('recoverInterrupted', () => {
    it('after the app is killed mid-push, reopening puts syncing records back to pending', async () => {
      await enqueue(db, entry(1), T0);
      await enqueue(db, entry(2), T0);
      await claimBatch(db, USER_A, T0);
      // The app dies here: no verdict, no release. Reopen the same database.
      await prepareDeviceDb(db, deviceMigrations);

      expect(await recoverInterrupted(db, at(60))).toBe(2);

      expect((await countByStatus(db)).pending).toBe(2);
      const again = await claimBatch(db, USER_A, at(61));
      expect(again.map((e) => e.recordId)).toEqual([ID(1), ID(2)]);
    });

    it('leaves synced, failed, conflict and rejected records alone', async () => {
      for (let n = 1; n <= 4; n += 1) await enqueue(db, entry(n), T0);
      await claimBatch(db, USER_A, T0);
      await applyVerdicts(
        db,
        [
          verdict(1, 'accepted'),
          verdict(2, 'retryable_error', 'busy'),
          verdict(3, 'conflict', 'locked'),
          verdict(4, 'rejected', 'invalid_input'),
        ],
        T0,
      );

      expect(await recoverInterrupted(db, at(1))).toBe(0);
      expect(await countByStatus(db)).toEqual({
        pending: 0,
        syncing: 0,
        synced: 1,
        failed: 1,
        conflict: 1,
        rejected: 1,
      });
    });
  });

  describe('authors on a shared phone (#54)', () => {
    const asB = (n: number, payload: Record<string, unknown> = { qty: n }): NewOutboxEntry => ({
      ...entry(n, payload),
      authorId: USER_B,
    });

    it("claims only the signed-in user's rows; the other user's wait as pending", async () => {
      await enqueue(db, entry(1), T0);
      await enqueue(db, asB(2), T0);
      await enqueue(db, entry(3), T0);

      const forB = await claimBatch(db, USER_B, T0);
      expect(forB.map((e) => e.recordId)).toEqual([ID(2)]);
      expect(await row(db, 1)).toMatchObject({ status: 'pending' });
      expect(await row(db, 3)).toMatchObject({ status: 'pending' });

      await applyVerdicts(db, [verdict(2, 'accepted')], T0);
      const forA = await claimBatch(db, USER_A, at(1));
      expect(forA.map((e) => e.recordId)).toEqual([ID(1), ID(3)]);
    });

    it('matches the author whatever its letter case', async () => {
      await enqueue(db, { ...entry(1), authorId: USER_A.toUpperCase() }, T0);
      expect(await countUnsent(db, USER_A.toUpperCase())).toBe(1);
      expect(await claimBatch(db, USER_A.toUpperCase(), T0)).toHaveLength(1);
    });

    it("an edit by B during A's push goes back to pending as B's", async () => {
      await enqueue(db, entry(1, { v: 'A' }), T0);
      await claimBatch(db, USER_A, T0);
      await enqueue(db, asB(1, { v: 'B' }), at(1));

      await applyVerdicts(db, [verdict(1, 'accepted')], at(2));

      expect(await row(db, 1)).toMatchObject({ status: 'pending', dirty: 0 });
      expect(await claimBatch(db, USER_A, at(3))).toEqual([]);
      expect(await claimBatch(db, USER_B, at(3))).toEqual([
        { entity: 'material_transactions', recordId: ID(1), payload: { v: 'B', saved_on: '2026-10-20' } },
      ]);
    });

    it('makes the last saver the author', async () => {
      await enqueue(db, entry(1), T0);
      await enqueue(db, asB(1, { qty: 7 }), at(1));

      expect(await claimBatch(db, USER_A, at(2))).toEqual([]);
      expect(await claimBatch(db, USER_B, at(2))).toEqual([
        { entity: 'material_transactions', recordId: ID(1), payload: { qty: 7, saved_on: '2026-10-20' } },
      ]);
    });

    it('never claims a row with no author, saved before migration 3', async () => {
      await db.run(
        `insert into outbox (entity, record_id, payload, created_at, updated_at)
         values ('material_transactions', ?, '{}', 'x', 'x')`,
        [ID(1)],
      );
      expect(await claimBatch(db, USER_A, T0)).toEqual([]);
      expect(await row(db, 1)).toMatchObject({ status: 'pending' });
    });

    it('refuses an author id of the wrong length at the table', async () => {
      await expect(
        db.run(
          `insert into outbox (entity, record_id, author_id, payload, created_at, updated_at)
           values ('material_transactions', ?, 'short', '{}', 'x', 'x')`,
          [ID(1)],
        ),
      ).rejects.toThrow(/CHECK/);
    });

    it("counts a user's unsent rows: everything but synced, and only theirs", async () => {
      for (let n = 1; n <= 5; n += 1) await enqueue(db, entry(n), T0);
      await enqueue(db, asB(6), T0);
      const batch = await claimBatch(db, USER_A, T0);
      await applyVerdicts(
        db,
        [
          verdict(1, 'accepted'),
          verdict(2, 'retryable_error', 'busy'),
          verdict(3, 'conflict', 'locked'),
          verdict(4, 'rejected', 'invalid_input'),
        ],
        T0,
      );
      await releaseBatch(db, batch, 'no_result', T0); // record 5 had no answer

      expect(await countUnsent(db, USER_A)).toBe(4);
      expect(await countUnsent(db, USER_B)).toBe(1);
      expect(await countByStatus(db, USER_B)).toMatchObject({ pending: 1, synced: 0 });
      expect((await countByStatus(db)).synced).toBe(1);
    });
  });

  describe('migration 3', () => {
    it('adds the author column to a phone that already has migrations 1 and 2, keeping its rows', async () => {
      const old = await openTestDeviceDb();
      await prepareDeviceDb(old, deviceMigrations.slice(0, 2));
      await old.run(
        `insert into outbox (entity, record_id, payload, created_at, updated_at)
         values ('daily_reports', ?, '{}', 'x', 'x')`,
        [ID(1)],
      );

      await prepareDeviceDb(old, deviceMigrations);

      expect(await readUserVersion(old)).toBe(deviceMigrations.length);
      expect(await old.all('select record_id, author_id from outbox')).toEqual([
        { record_id: ID(1), author_id: null },
      ]);
    });
  });

  describe('needs attention and retry now (#68)', () => {
    const asB = (n: number): NewOutboxEntry => ({ ...entry(n), authorId: USER_B });

    it("lists this user's conflict and rejected records, newest first, up to the limit", async () => {
      for (let n = 1; n <= 4; n += 1) await enqueue(db, entry(n), T0);
      await enqueue(db, asB(5), T0);
      await claimBatch(db, USER_A, T0);
      await applyVerdicts(db, [verdict(1, 'rejected', 'invalid_input'), verdict(2, 'accepted')], at(1));
      await applyVerdicts(db, [verdict(3, 'conflict', 'reviewed')], at(2));
      await applyVerdicts(db, [verdict(4, 'retryable_error', 'busy')], at(3));
      await claimBatch(db, USER_B, T0);
      await applyVerdicts(db, [verdict(5, 'rejected', 'permission_denied')], at(4));

      expect(await listAttention(db, USER_A)).toEqual([
        { entity: 'material_transactions', recordId: ID(3), status: 'conflict', reason: 'reviewed', updatedAt: at(2).toISOString(), siteId: null, day: null },
        { entity: 'material_transactions', recordId: ID(1), status: 'rejected', reason: 'invalid_input', updatedAt: at(1).toISOString(), siteId: null, day: null },
      ]);
      expect(await listAttention(db, USER_A, 1)).toHaveLength(1);
    });

    it('brings back the site and day each record is for (A14)', async () => {
      const SITE = '51000000-0000-4000-8000-0000000000aa';
      const MATERIAL = '66000000-0000-4000-8000-0000000000bb';
      await db.run(
        `insert into mirror_materials (id, site_id, name, unit, threshold_milli, balance_milli) values (?, ?, 'Cement', 'bag', null, 0)`,
        [MATERIAL, SITE],
      );
      await enqueue(db, { ...entry(1, { site_id: SITE.toUpperCase(), report_date: '2026-11-05' }), entity: 'daily_reports' }, T0);
      await enqueue(db, { ...entry(2, { site_id: SITE, attendance_date: '2026-11-04' }), entity: 'attendance_entries' }, T0);
      await enqueue(db, entry(3, { material_id: MATERIAL, occurred_on: '2026-11-03' }), T0);
      await enqueue(db, { ...entry(4, { report_id: ID(1) }), entity: 'report_photos' }, T0);
      await claimBatch(db, USER_A, T0);
      await applyVerdicts(
        db,
        [
          { ...verdict(1, 'conflict', 'reviewed'), entity: 'daily_reports' },
          { ...verdict(2, 'rejected', 'locked'), entity: 'attendance_entries' },
          verdict(3, 'rejected', 'invalid_input'),
          { ...verdict(4, 'rejected', 'invalid_input'), entity: 'report_photos' },
        ],
        at(1),
      );

      const byId = Object.fromEntries((await listAttention(db, USER_A)).map((r) => [r.recordId, r]));
      expect(byId[ID(1)]).toMatchObject({ siteId: SITE, day: '2026-11-05' });
      expect(byId[ID(2)]).toMatchObject({ siteId: SITE, day: '2026-11-04' });
      expect(byId[ID(3)]).toMatchObject({ siteId: SITE, day: null }); // the site comes through its material
      expect(byId[ID(4)]).toMatchObject({ siteId: null, day: null });
    });

    it('lists nothing and changes nothing without an author, rather than covering every user', async () => {
      await enqueue(db, entry(1), T0);
      await claimBatch(db, USER_A, T0);
      await applyVerdicts(db, [verdict(1, 'rejected', 'invalid_input')], T0);
      await enqueue(db, entry(2), T0);
      await claimBatch(db, USER_A, T0);
      await applyVerdicts(db, [verdict(2, 'retryable_error', 'busy')], T0);

      // @ts-expect-error: the author is required, so a caller cannot forget it
      expect(await listAttention(db)).toEqual([]);
      // @ts-expect-error: the author is required, so a caller cannot forget it
      expect(await retryFailedNow(db, undefined, at(1))).toBe(0);
      expect(await row(db, 2)).toMatchObject({ status: 'failed', attempts: 1 });
      expect((await row(db, 2))?.next_attempt_at).not.toBeNull();
    });

    it("makes only this user's failed records due now, and leaves the rest alone", async () => {
      for (let n = 1; n <= 3; n += 1) await enqueue(db, entry(n), T0);
      await enqueue(db, asB(4), T0);
      await claimBatch(db, USER_A, T0);
      await applyVerdicts(
        db,
        [verdict(1, 'retryable_error', 'busy'), verdict(2, 'rejected', 'invalid_input'), verdict(3, 'conflict', 'duplicate')],
        T0,
      );
      await claimBatch(db, USER_B, T0);
      await applyVerdicts(db, [verdict(4, 'retryable_error', 'busy')], T0);
      expect(await claimBatch(db, USER_A, at(1))).toEqual([]); // backing off for 30 s

      expect(await retryFailedNow(db, USER_A, at(1))).toBe(1);

      expect((await claimBatch(db, USER_A, at(1))).map((e) => e.recordId)).toEqual([ID(1)]);
      expect(await row(db, 2)).toMatchObject({ status: 'rejected' });
      expect(await row(db, 3)).toMatchObject({ status: 'conflict' });
      expect(await claimBatch(db, USER_B, at(1))).toEqual([]); // B still backing off
    });
  });

  describe('listRecords: a capture screen reads its own records back (#79)', () => {
    const SITE_A = '51000000-0000-4000-8000-000000000001';
    const SITE_B = '51000000-0000-4000-8000-000000000002';
    const visit = (n: number, siteId: string, authorId = USER_A): NewOutboxEntry => ({
      entity: 'site_visits',
      recordId: ID(n),
      authorId,
      payload: { site_id: siteId, n },
    });

    it('returns only this author, this entity and (when asked) this site, newest first', async () => {
      await enqueue(db, visit(1, SITE_A), T0);
      await enqueue(db, visit(2, SITE_B), T0);
      await enqueue(db, visit(3, SITE_A), T0);
      await enqueue(db, visit(4, SITE_A, USER_B), T0);
      await enqueue(db, { ...entry(5), payload: { site_id: SITE_A } }, T0); // another entity

      const mine = await listRecords(db, USER_A, 'site_visits', { siteId: SITE_A });
      expect(mine.map((r) => r.recordId)).toEqual([ID(3), ID(1)]);
      expect(mine[0]).toMatchObject({ entity: 'site_visits', status: 'pending', reason: null, payload: { site_id: SITE_A, n: 3 } });

      expect((await listRecords(db, USER_A, 'site_visits')).map((r) => r.recordId)).toEqual([ID(3), ID(2), ID(1)]);
    });

    it('keeps one worker and one month when asked, whatever the letter case of the worker id', async () => {
      const mark = (n: number, workerId: string, date: string): NewOutboxEntry => ({
        entity: 'site_visits',
        recordId: ID(n),
        authorId: USER_A,
        payload: { site_id: SITE_A, worker_id: workerId, attendance_date: date },
      });
      await enqueue(db, mark(1, 'AA-1', '2026-11-10'), T0);
      await enqueue(db, mark(2, 'aa-1', '2026-10-31'), T0);
      await enqueue(db, mark(3, 'BB-2', '2026-11-10'), T0);
      await enqueue(db, mark(4, 'aa-1', '2026-11-11'), T0);

      const rows = await listRecords(db, USER_A, 'site_visits', { siteId: SITE_A, workerId: 'AA-1', month: '2026-11' });
      expect(rows.map((r) => r.recordId)).toEqual([ID(4), ID(1)]);
    });

    it('keeps one attendance date when asked, across every site', async () => {
      const mark = (n: number, siteId: string, date: string): NewOutboxEntry => ({
        entity: 'site_visits',
        recordId: ID(n),
        authorId: USER_A,
        payload: { site_id: siteId, attendance_date: date },
      });
      await enqueue(db, mark(1, SITE_A, '2026-11-10'), T0);
      await enqueue(db, mark(2, SITE_B, '2026-11-10'), T0);
      await enqueue(db, mark(3, SITE_A, '2026-11-11'), T0);

      const rows = await listRecords(db, USER_A, 'site_visits', { date: '2026-11-10' });
      expect(rows.map((r) => r.recordId)).toEqual([ID(2), ID(1)]);
    });

    it('carries the status and reason the verdict left', async () => {
      await enqueue(db, visit(1, SITE_A), T0);
      await claimBatch(db, USER_A, T0);
      await applyVerdicts(db, [{ ...verdict(1, 'conflict', 'checked_out'), entity: 'site_visits' }], T0);

      expect(await listRecords(db, USER_A, 'site_visits')).toEqual([
        expect.objectContaining({ recordId: ID(1), status: 'conflict', reason: 'checked_out' }),
      ]);
    });

    it("never falls back to every user's records", async () => {
      await enqueue(db, visit(1, SITE_A, USER_B), T0);
      expect(await listRecords(db, '', 'site_visits')).toEqual([]);
      expect(await listRecords(db, USER_A, 'site_visits')).toEqual([]);
    });

    it('keeps a synced record, which is how a restarted app finds its open visit', async () => {
      await enqueue(db, visit(1, SITE_A), T0);
      await claimBatch(db, USER_A, T0);
      await applyVerdicts(db, [{ ...verdict(1, 'accepted'), entity: 'site_visits' }], T0);
      expect(await listRecords(db, USER_A, 'site_visits')).toHaveLength(1);
    });

    it('matches a site id in any letter case and follows a record that is saved again', async () => {
      await enqueue(db, visit(1, SITE_A.toUpperCase()), T0);
      expect(await listRecords(db, USER_A, 'site_visits', { siteId: SITE_A })).toHaveLength(1);
      expect(await listRecords(db, USER_A, 'site_visits', { siteId: SITE_A.toUpperCase() })).toHaveLength(1);

      await enqueue(db, visit(1, SITE_B), T0);
      expect(await listRecords(db, USER_A, 'site_visits', { siteId: SITE_A })).toHaveLength(0);
      expect(await listRecords(db, USER_A, 'site_visits', { siteId: SITE_B })).toHaveLength(1);
    });
  });

  describe('a report photo whose file is not on the server (#81)', () => {
    const photo = async (n: number, state: 'waiting' | 'uploaded' | 'refused') => {
      await enqueue(db, { entity: 'report_photos', recordId: ID(n), authorId: USER_A, payload: {} }, T0);
      await db.run(`update outbox set status = 'synced' where record_id = ?`, [ID(n)]);
      await db.run(
        `insert into report_photo_files (record_id, author_id, report_id, local_uri, storage_path,
           content_type, size_bytes, state, created_at, updated_at)
         values (?, ?, ?, 'file:///p.jpg', 'a/b.jpg', 'image/jpeg', 10, ?, 'x', 'x')`,
        [ID(n), USER_A, ID(9), state],
      );
    };

    it('counts a waiting file as unsent and a refused one as needing attention', async () => {
      await photo(1, 'waiting');
      await photo(2, 'uploaded');
      await photo(3, 'refused');

      expect(await countByStatus(db, USER_A)).toMatchObject({ pending: 1, synced: 1, rejected: 1 });
      expect(await listAttention(db, USER_A)).toEqual([
        expect.objectContaining({ recordId: ID(3), status: 'rejected', reason: 'photo_file' }),
      ]);
    });
  });

  describe('a money photo whose file is not on the server (ADR-088)', () => {
    const photo = async (n: number, state: 'waiting' | 'uploaded' | 'refused') => {
      await enqueue(db, { entity: 'money_photos', recordId: ID(n), authorId: USER_A, payload: {} }, T0);
      await db.run(`update outbox set status = 'synced', updated_at = '2000-01-01' where record_id = ?`, [ID(n)]);
      await db.run(
        `insert into money_photo_files (record_id, author_id, entry_id, local_uri, storage_path,
           content_type, size_bytes, state, created_at, updated_at)
         values (?, ?, ?, 'file:///p.jpg', 'a/b.jpg', 'image/jpeg', 10, ?, 'x', 'x')`,
        [ID(n), USER_A, ID(9), state],
      );
    };

    it('counts a waiting file as unsent, a refused one as needing attention, and keeps the waiting row', async () => {
      await photo(1, 'waiting');
      await photo(2, 'uploaded');
      await photo(3, 'refused');

      expect(await countByStatus(db, USER_A)).toMatchObject({ pending: 1, synced: 1, rejected: 1 });
      expect(await listAttention(db, USER_A)).toEqual([
        expect.objectContaining({ entity: 'money_photos', recordId: ID(3), reason: 'photo_file' }),
      ]);
      await pruneSynced(db, T0);
      expect((await rows(db)).map((r) => r.record_id)).toEqual([ID(1)]);
    });
  });

  describe('pruneSynced: old synced rows go, rows a screen needs stay (ADR-073)', () => {
    const daysAgo = (d: number) => new Date(T0.getTime() - d * 86_400_000).toISOString();
    const put = (n: number, entity: string, status: string, age: number, payload: Record<string, unknown> = {}) =>
      db.run(
        `insert into outbox (entity, record_id, author_id, payload, status, created_at, updated_at)
         values (?, ?, ?, ?, ?, 'x', ?)`,
        [entity, ID(n), USER_A, JSON.stringify(payload), status, daysAgo(age)],
      );
    const left = async () => (await rows(db)).map((r) => r.record_id);

    it('deletes a 91 day synced row and keeps an 89 day one', async () => {
      await put(1, 'material_transactions', 'synced', 91);
      await put(2, 'material_transactions', 'synced', 89);

      expect(await pruneSynced(db, T0)).toBe(1);
      expect(await left()).toEqual([ID(2)]);
    });

    it('keeps every status that is not synced, whatever the age', async () => {
      const statuses = ['pending', 'syncing', 'failed', 'conflict', 'rejected'];
      for (const [i, status] of statuses.entries()) await put(i + 1, 'material_transactions', status, 400);

      expect(await pruneSynced(db, T0)).toBe(0);
      expect(await left()).toHaveLength(statuses.length);
    });

    it('keeps an old visit with no check-out and deletes one that has it', async () => {
      await put(1, 'site_visits', 'synced', 200, { check_out_at: null });
      await put(2, 'site_visits', 'synced', 200, {});
      await put(3, 'site_visits', 'synced', 200, { check_out_at: '2026-05-01T10:00:00.000Z' });

      await pruneSynced(db, T0);
      expect(await left()).toEqual([ID(1), ID(2)]);
    });

    it('keeps an old draft report and deletes a submitted one', async () => {
      await put(1, 'daily_reports', 'synced', 200, { status: 'draft' });
      await put(2, 'daily_reports', 'synced', 200, { status: 'submitted' });

      await pruneSynced(db, T0);
      expect(await left()).toEqual([ID(1)]);
    });

    it('keeps a report photo whose file is still waiting and deletes one that was uploaded', async () => {
      await put(1, 'report_photos', 'synced', 200);
      await put(2, 'report_photos', 'synced', 200);
      await put(3, 'report_photos', 'synced', 200);
      for (const [n, state] of [[1, 'waiting'], [2, 'uploaded']] as const) {
        await db.run(
          `insert into report_photo_files (record_id, author_id, report_id, local_uri, storage_path,
             content_type, size_bytes, state, created_at, updated_at)
           values (?, ?, ?, 'file:///p.jpg', 'a/b.jpg', 'image/jpeg', 10, ?, 'x', 'x')`,
          [ID(n), USER_A, ID(9), state],
        );
      }

      await pruneSynced(db, T0);
      expect(await left()).toEqual([ID(1)]);
    });

    it('deletes nothing the second time', async () => {
      await put(1, 'material_transactions', 'synced', 120);

      expect(await pruneSynced(db, T0)).toBe(1);
      expect(await pruneSynced(db, T0)).toBe(0);
    });
  });

  describe('migration 18: site column and read indexes', () => {
    const SITE = '51000000-0000-4000-8000-0000000000aa';
    const insertOld = (db: DeviceDb, n: number, entity: string, payload: string) =>
      db.run(
        `insert into outbox (entity, record_id, author_id, payload, created_at, updated_at)
         values (?, ?, ?, ?, 'x', 'x')`,
        [entity, ID(n), USER_A, payload],
      );

    it('fills site_id for old rows that name a site and leaves the rest null', async () => {
      const old = await openTestDeviceDb();
      await prepareDeviceDb(old, deviceMigrations.slice(0, 17));
      await insertOld(old, 1, 'site_visits', JSON.stringify({ site_id: SITE.toUpperCase() }));
      await insertOld(old, 2, 'material_transactions', JSON.stringify({ qty: 1 }));
      await insertOld(old, 3, 'site_visits', JSON.stringify({ site_id: 'not-a-uuid' }));

      await prepareDeviceDb(old, deviceMigrations);

      expect(await old.all('select record_id, site_id from outbox order by seq')).toEqual([
        { record_id: ID(1), site_id: SITE },
        { record_id: ID(2), site_id: null },
        { record_id: ID(3), site_id: null },
      ]);
    });

    it('reads by site and by entity through the new indexes', async () => {
      const plan = async (sql: string, params: string[]) =>
        (await db.all<{ detail: string }>(`explain query plan ${sql}`, params)).map((r) => r.detail).join(' ');

      expect(
        await plan('select seq from outbox where author_id = ? and entity = ? and site_id = ? order by seq desc', [
          USER_A,
          'site_visits',
          SITE,
        ]),
      ).toContain('outbox_author_entity_site_seq');
      expect(
        await plan('select seq from outbox where author_id = ? and entity = ? order by seq desc', [USER_A, 'site_visits']),
      ).toContain('outbox_author_entity_seq');
    });
  });

  describe('newRecordId', () => {
    it('makes a fresh uuid each time', () => {
      const a = newRecordId();
      const b = newRecordId();
      expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
      expect(a).not.toBe(b);
    });
  });
});
