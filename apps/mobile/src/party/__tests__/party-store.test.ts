import type { DeviceDb } from '../../db/device-db';
import { deviceMigrations } from '../../db/migrations';
import { prepareDeviceDb } from '../../db/prepare-device-db';
import { openTestDeviceDb } from '../../db/test-support/sqljs-device-db';
import { listRecords } from '../../sync/outbox';
import { runPull, type MirrorSource } from '../../sync/pull';
import { PartyError } from '../party';
import { loadSiteParties, reverseBill, saveBill, saveParty, saveRequest } from '../party-store';

// ADR-085: parties and bills on the phone, under the signed-in user.

jest.mock('expo-crypto', () => {
  let n = 0;
  return { randomUUID: () => `eeeeeeee-0000-4000-8000-${String((n += 1)).padStart(12, '0')}` };
});

const USER_A = '11111111-0000-4000-8000-00000000000a';
const USER_B = '22222222-0000-4000-8000-00000000000b';
const ORG = '0a0a0a0a-0000-4000-8000-0000000000a1';
const SITE = '51000000-0000-4000-8000-000000000001';
const PULLED = new Date('2026-12-17T08:00:00.000Z');
const NOW = new Date('2026-12-17T09:00:00.000Z'); // 14:30 IST, 17 Dec
const SHARMA = 'd1000000-0000-4000-8000-000000000001';
const SERVER_BILL = 'e1000000-0000-4000-8000-000000000001';

const billRow = (over: Record<string, unknown> = {}) => ({
  id: SERVER_BILL, site_id: SITE, party_id: SHARMA, entry_date: '2026-12-10', kind: 'bill', amount_paise: 500000, note: null, reverses_id: null, ...over,
});

const requestRow = (over: Record<string, unknown> = {}) => ({
  id: 'f1000000-0000-4000-8000-000000000001', site_id: SITE, party_id: SHARMA, amount_paise: 100000, note: null, status: 'pending', reason: null, cash_entry_id: null,
  requested_at: '2026-12-16T08:00:00Z', ...over,
});

/** A server where USER_A holds one site, one party, and whatever bills and requests a test gives. */
function mirrorSource(user = USER_A, bills: Record<string, unknown>[] = [], requests: Record<string, unknown>[] = []): MirrorSource {
  const data = {
    sites: [{ id: SITE, org_id: ORG, name: 'Kothrud', address: 'Pune', status: 'active', latitude: 18.5, longitude: 73.8, geofence_radius_m: 200, approval_status: 'approved' }],
    materials: [],
    roster: [],
    approved_days: [],
    month_entries: [],
    report_status: [],
    advances: [],
    cash_entries: [],
    parties: [{ id: SHARMA, org_id: ORG, name: 'Sharma Traders' }],
    party_entries: bills,
    payment_requests: requests,
    work_items: [],
    expense_heads: [], material_requests: [], store_items: [], store_out: [], work_orders: [], vehicles: [], fuel_stock: [], tasks: [], task_comments: [],
  };
  return { currentUserId: async () => user, fetchPage: async (kind, _u, after) => (after === null ? data[kind] : []) };
}

const outbox = (db: DeviceDb, entity: string) =>
  db.all<{ record_id: string; status: string; payload: string }>(`select record_id, status, payload from outbox where entity = ? order by seq`, [entity]);
const codeOf = async (work: () => Promise<unknown>) => {
  try {
    await work();
  } catch (error) {
    return error instanceof PartyError ? error.code : 'not_a_party_error';
  }
  return null;
};

describe('party store', () => {
  let db: DeviceDb;
  beforeEach(async () => {
    db = await openTestDeviceDb();
    await prepareDeviceDb(db, deviceMigrations);
    await runPull(db, mirrorSource(USER_A, [billRow()]), { now: () => PULLED });
  });

  describe('saveParty', () => {
    it('queues one parties record under the user, with exactly the handler payload', async () => {
      const id = await saveParty(db, USER_A, SITE, '  Gupta Cement ', NOW);

      const rows = await listRecords(db, USER_A, 'parties');
      expect(rows.map((r) => [r.recordId, r.status, r.payload])).toEqual([[id, 'pending', { site_id: SITE, name: 'Gupta Cement' }]]);
      expect(rows).toHaveLength(1);
    });

    it('refuses a blank name, a name the mirror holds in other letters, and one already queued, writing nothing', async () => {
      expect(await codeOf(() => saveParty(db, USER_A, SITE, '  ', NOW))).toBe('name_required');
      expect(await codeOf(() => saveParty(db, USER_A, SITE, 'SHARMA TRADERS', NOW))).toBe('name_taken');
      await saveParty(db, USER_A, SITE, 'Gupta Cement', NOW);
      expect(await codeOf(() => saveParty(db, USER_A, SITE, 'gupta cement', NOW))).toBe('name_taken');

      expect(await outbox(db, 'parties')).toHaveLength(1);
    });
  });

  describe('organisation scope', () => {
    it("neither offers nor matches the names of another organisation's parties", async () => {
      const other = '0a0a0a0a-0000-4000-8000-0000000000a2';
      const theirs = 'd1000000-0000-4000-8000-000000000002';
      await db.run(`insert into mirror_parties (id, org_id, name) values (?, ?, ?)`, [theirs, other, 'Gupta Cement']);

      expect((await loadSiteParties(db, USER_A, SITE)).parties.map((p) => p.name)).toEqual(['Sharma Traders']);
      expect(await codeOf(() => saveBill(db, USER_A, SITE, { partyId: theirs, amount: '10', note: '' }, NOW))).toBe('party_required');
      expect(await codeOf(() => saveParty(db, USER_A, SITE, 'Gupta Cement', NOW))).toBeNull();
    });
  });

  describe('saveBill', () => {
    it('queues one party_entries record with exactly the handler payload, dated today in India by default', async () => {
      const id = await saveBill(db, USER_A, SITE, { partyId: SHARMA, amount: '2500', note: 'Sand' }, NOW);

      const rows = await listRecords(db, USER_A, 'party_entries', { siteId: SITE });
      expect(rows.map((r) => [r.recordId, r.payload])).toEqual([
        [id, { site_id: SITE, party_id: SHARMA, entry_date: '2026-12-17', amount_paise: 250000, note: 'Sand', reverses_id: null, saved_on: '2026-12-17' }],
      ]);
    });

    it('takes a party that is only queued, so a bill can follow a new party offline', async () => {
      const partyId = await saveParty(db, USER_A, SITE, 'Gupta Cement', NOW);
      await saveBill(db, USER_A, SITE, { partyId, amount: '100', note: '' }, NOW);

      expect(await outbox(db, 'party_entries')).toHaveLength(1);
    });

    it('refuses a party the phone does not know, and a bad amount, writing nothing', async () => {
      expect(await codeOf(() => saveBill(db, USER_A, SITE, { partyId: 'd1000000-0000-4000-8000-0000000000ff', amount: '10', note: '' }, NOW))).toBe('party_required');
      expect(await codeOf(() => saveBill(db, USER_A, SITE, { partyId: SHARMA, amount: '0', note: '' }, NOW))).toBe('amount_zero');

      expect(await outbox(db, 'party_entries')).toHaveLength(0);
    });
  });

  describe('payment requests', () => {
    it('queues one payment_requests record under the user, with exactly the handler payload', async () => {
      const id = await saveRequest(db, USER_A, SITE, { partyId: SHARMA, amount: '1500.50', note: ' Sand ' }, NOW);

      const rows = await listRecords(db, USER_A, 'payment_requests', { siteId: SITE });
      expect(rows.map((r) => [r.recordId, r.status, r.payload])).toEqual([
        [id, 'pending', { site_id: SITE, party_id: SHARMA, amount_paise: 150050, note: 'Sand' }],
      ]);
    });

    it('refuses an unknown party, a refused party, more than is owed and a bad amount, writing nothing', async () => {
      expect(await codeOf(() => saveRequest(db, USER_A, SITE, { partyId: 'd1000000-0000-4000-8000-0000000000ff', amount: '10', note: '' }, NOW))).toBe('party_required');
      expect(await codeOf(() => saveRequest(db, USER_A, SITE, { partyId: SHARMA, amount: '5000.01', note: '' }, NOW))).toBe('more_than_owed');
      expect(await codeOf(() => saveRequest(db, USER_A, SITE, { partyId: SHARMA, amount: '0', note: '' }, NOW))).toBe('amount_zero');
      const queued = await saveParty(db, USER_A, SITE, 'Gupta Cement', NOW);
      await db.run(`update outbox set status = 'rejected', reason = 'invalid_input' where record_id = ?`, [queued]);
      expect(await codeOf(() => saveRequest(db, USER_A, SITE, { partyId: queued, amount: '10', note: '' }, NOW))).toBe('party_required');

      expect(await outbox(db, 'payment_requests')).toHaveLength(0);
    });

    it('lets a bill still waiting to send be asked for, since it counts in what is owed', async () => {
      await saveBill(db, USER_A, SITE, { partyId: SHARMA, amount: '1000', note: '' }, NOW);

      await saveRequest(db, USER_A, SITE, { partyId: SHARMA, amount: '6000', note: '' }, NOW);

      expect(await outbox(db, 'payment_requests')).toHaveLength(1);
    });

    it('lists a request waiting to send, and counts it as waiting', async () => {
      const id = await saveRequest(db, USER_A, SITE, { partyId: SHARMA, amount: '1000', note: '' }, NOW);

      const { requests, waiting } = await loadSiteParties(db, USER_A, SITE);

      expect(requests).toEqual([
        { recordId: id, partyId: SHARMA, amountPaise: 100000, note: null, status: 'pending', reason: null, decision: null, declineReason: null, canAddPhoto: true },
      ]);
      expect(waiting).toBe(1);
    });

    it('takes the office answer from the mirror once the server holds the request', async () => {
      const id = await saveRequest(db, USER_A, SITE, { partyId: SHARMA, amount: '1000', note: '' }, NOW);
      await db.run(`update outbox set status = 'synced' where record_id = ?`, [id]);
      await runPull(db, mirrorSource(USER_A, [billRow()], [requestRow({ id, status: 'declined', reason: 'Not agreed' })]), { now: () => PULLED });

      const { requests, waiting } = await loadSiteParties(db, USER_A, SITE);

      expect(requests).toHaveLength(1);
      expect(requests[0]).toMatchObject({ recordId: id, status: 'synced', decision: 'declined', declineReason: 'Not agreed' });
      expect(waiting).toBe(0);
    });

    it('lists a request asked on another phone, newest first after this phone’s own', async () => {
      await runPull(db, mirrorSource(USER_A, [billRow()], [requestRow({ status: 'paid' })]), { now: () => PULLED });
      const own = await saveRequest(db, USER_A, SITE, { partyId: SHARMA, amount: '10', note: '' }, NOW);

      const { requests } = await loadSiteParties(db, USER_A, SITE);

      expect(requests.map((r) => [r.recordId === own ? 'own' : 'other', r.status, r.decision])).toEqual([
        ['own', 'pending', null],
        ['other', 'synced', 'paid'],
      ]);
    });

    it('shows another user none of it', async () => {
      await saveRequest(db, USER_A, SITE, { partyId: SHARMA, amount: '10', note: '' }, NOW);

      expect((await loadSiteParties(db, USER_B, SITE)).requests).toEqual([]);
    });
  });

  describe('loadSiteParties', () => {
    it('lists the mirror’s parties with what is owed, and counts a waiting bill in it', async () => {
      await saveBill(db, USER_A, SITE, { partyId: SHARMA, amount: '1000', note: '' }, NOW);

      const { parties, lines, waiting } = await loadSiteParties(db, USER_A, SITE);

      expect(parties.map((p) => [p.name, p.balance.owedPaise])).toEqual([['Sharma Traders', 600000]]);
      expect(lines.map((l) => [l.entryDate, l.amountPaise, l.status])).toEqual([
        ['2026-12-17', 100000, 'pending'],
        ['2026-12-10', 500000, 'synced'],
      ]);
      expect(waiting).toBe(1);
    });

    it('lists a queued party with the mirror’s, by name', async () => {
      await saveParty(db, USER_A, SITE, 'Gupta Cement', NOW);

      expect((await loadSiteParties(db, USER_A, SITE)).parties.map((p) => p.name)).toEqual(['Gupta Cement', 'Sharma Traders']);
    });

    it('shows a bill once when the outbox and the mirror both hold it', async () => {
      const id = await saveBill(db, USER_A, SITE, { partyId: SHARMA, amount: '1000', note: '' }, NOW);
      await db.run(`update outbox set status = 'synced' where record_id = ?`, [id]);
      await runPull(db, mirrorSource(USER_A, [billRow(), billRow({ id, entry_date: '2026-12-17', amount_paise: 100000 })]), { now: () => PULLED });

      expect((await loadSiteParties(db, USER_A, SITE)).lines).toHaveLength(2);
    });

    it('keeps a party the server refused in the list with its reason, and does not count a refused bill', async () => {
      const partyId = await saveParty(db, USER_A, SITE, 'Gupta Cement', NOW);
      const billId = await saveBill(db, USER_A, SITE, { partyId: SHARMA, amount: '1000', note: '' }, NOW);
      await db.run(`update outbox set status = 'conflict', reason = 'duplicate' where record_id = ?`, [partyId]);
      await db.run(`update outbox set status = 'rejected', reason = 'permission_denied' where record_id = ?`, [billId]);

      const { parties, waiting } = await loadSiteParties(db, USER_A, SITE);

      expect(parties.map((p) => [p.name, p.balance.owedPaise, p.status, p.reason])).toEqual([
        ['Gupta Cement', 0, 'conflict', 'duplicate'],
        ['Sharma Traders', 500000, 'synced', null],
      ]);
      expect(waiting).toBe(0);
    });

    it('does not let a bill use a refused party, and lets its name be tried again', async () => {
      const partyId = await saveParty(db, USER_A, SITE, 'Gupta Cement', NOW);
      await db.run(`update outbox set status = 'conflict', reason = 'duplicate' where record_id = ?`, [partyId]);

      expect(await codeOf(() => saveBill(db, USER_A, SITE, { partyId, amount: '10', note: '' }, NOW))).toBe('party_required');
      expect(await codeOf(() => saveParty(db, USER_A, SITE, 'Gupta Cement', NOW))).toBeNull();
    });

    it('counts a party waiting to send, and shows its state, as well as the bills', async () => {
      const partyId = await saveParty(db, USER_A, SITE, 'Gupta Cement', NOW);
      expect((await loadSiteParties(db, USER_A, SITE)).waiting).toBe(1);

      await saveBill(db, USER_A, SITE, { partyId, amount: '10', note: '' }, NOW);
      const { parties, waiting } = await loadSiteParties(db, USER_A, SITE);

      expect(waiting).toBe(2);
      expect(parties.find((p) => p.id === partyId)).toMatchObject({ status: 'pending', reason: null });
    });

    it('keeps the bills of a refused party under its name, not as an unknown party', async () => {
      const partyId = await saveParty(db, USER_A, SITE, 'Gupta Cement', NOW);
      await saveBill(db, USER_A, SITE, { partyId, amount: '10', note: '' }, NOW);
      await db.run(`update outbox set status = 'conflict', reason = 'duplicate' where record_id = ?`, [partyId]);

      const { parties, lines } = await loadSiteParties(db, USER_A, SITE);

      expect(parties.map((p) => p.id)).toContain(partyId);
      expect(lines.filter((l) => l.partyId === partyId)).toHaveLength(1);
    });

    it('shows nothing of this to another user on the phone', async () => {
      await saveBill(db, USER_A, SITE, { partyId: SHARMA, amount: '1000', note: '' }, NOW);

      expect(await loadSiteParties(db, USER_B, SITE)).toEqual({ parties: [], lines: [], requests: [], waiting: 0 });
    });
  });

  describe('reverseBill', () => {
    /** A bill this user saved on this phone, and the server has confirmed. */
    const ownBill = async () => {
      const id = await saveBill(db, USER_A, SITE, { partyId: SHARMA, amount: '1000', note: '' }, NOW);
      await db.run(`update outbox set status = 'synced' where record_id = ?`, [id]);
      return id;
    };

    it('queues a cancellation that repeats the party, day and whole amount, and nets the account out', async () => {
      const bill = await ownBill();
      const id = await reverseBill(db, USER_A, SITE, bill, NOW);

      const rows = await listRecords(db, USER_A, 'party_entries', { siteId: SITE });
      expect(rows.find((r) => r.recordId === id)?.payload).toEqual({
        site_id: SITE, party_id: SHARMA, entry_date: '2026-12-17', amount_paise: 100000, note: null, reverses_id: bill, saved_on: '2026-12-17',
      });
      const { parties, lines } = await loadSiteParties(db, USER_A, SITE);
      expect(parties[0]?.balance.owedPaise).toBe(500000);
      expect(lines.find((l) => l.recordId === bill)).toMatchObject({ cancelled: true, canCancel: false });
    });

    it('cancels a bill once', async () => {
      const bill = await ownBill();
      await reverseBill(db, USER_A, SITE, bill, NOW);

      expect(await codeOf(() => reverseBill(db, USER_A, SITE, bill, NOW))).toBe('already_cancelled');
    });

    it('cancels again when the first cancellation was refused', async () => {
      const bill = await ownBill();
      const first = await reverseBill(db, USER_A, SITE, bill, NOW);
      await db.run(`update outbox set status = 'rejected', reason = 'invalid_state' where record_id = ?`, [first]);

      expect(await codeOf(() => reverseBill(db, USER_A, SITE, bill, NOW))).toBeNull();
    });

    it('treats a cancellation in conflict as not done: the bill is not marked cancelled, can be cancelled again, and still counts', async () => {
      const bill = await ownBill();
      const first = await reverseBill(db, USER_A, SITE, bill, NOW);
      await db.run(`update outbox set status = 'conflict', reason = 'duplicate' where record_id = ?`, [first]);

      const { parties, lines } = await loadSiteParties(db, USER_A, SITE);

      expect(lines.find((l) => l.recordId === bill)).toMatchObject({ cancelled: false, canCancel: true });
      expect(parties[0]?.balance.owedPaise).toBe(600000);
    });

    it('does not offer to cancel a bill this user did not save on this phone, as the server lets a supervisor cancel only their own', async () => {
      const { lines } = await loadSiteParties(db, USER_A, SITE);

      expect(lines.find((l) => l.recordId === SERVER_BILL)).toMatchObject({ status: 'synced', canCancel: false });
      expect(await codeOf(() => reverseBill(db, USER_A, SITE, SERVER_BILL, NOW))).toBe('bill_not_found');
    });

    it('does not cancel a bill the server has not confirmed, an unknown record, or a payment', async () => {
      const waiting = await saveBill(db, USER_A, SITE, { partyId: SHARMA, amount: '10', note: '' }, NOW);
      expect(await codeOf(() => reverseBill(db, USER_A, SITE, waiting, NOW))).toBe('bill_not_found');
      expect(await codeOf(() => reverseBill(db, USER_A, SITE, 'ffffffff-0000-4000-8000-000000000000', NOW))).toBe('bill_not_found');

      const PAID = 'e1000000-0000-4000-8000-000000000009';
      await runPull(db, mirrorSource(USER_A, [billRow({ id: PAID, kind: 'payment' })]), { now: () => PULLED });
      expect(await codeOf(() => reverseBill(db, USER_A, SITE, PAID, NOW))).toBe('bill_not_found');
    });
  });
});
