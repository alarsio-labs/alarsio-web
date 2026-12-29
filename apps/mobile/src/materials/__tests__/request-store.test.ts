import type { DeviceDb } from '../../db/device-db';
import { deviceMigrations } from '../../db/migrations';
import { prepareDeviceDb } from '../../db/prepare-device-db';
import { openTestDeviceDb } from '../../db/test-support/sqljs-device-db';
import { applyVerdicts, claimBatch, listRecords } from '../../sync/outbox';
import { runPull, type MirrorSource } from '../../sync/pull';
import { MovementError } from '../movement';
import { addRequestPhoto, linkReceipt, loadSiteRequests, saveRequest } from '../request-store';

jest.mock('expo-crypto', () => {
  let n = 0;
  return { randomUUID: () => `eeeeeeee-0000-4000-8000-${String((n += 1)).padStart(12, '0')}` };
});

const USER_A = '11111111-0000-4000-8000-00000000000a';
const USER_B = '22222222-0000-4000-8000-00000000000b';
const ORG = '0a0a0a0a-0000-4000-8000-0000000000a1';
const SITE = '51000000-0000-4000-8000-000000000001';
const SITE_2 = '51000000-0000-4000-8000-000000000002';
const CEMENT = 'a1000000-0000-4000-8000-000000000001';
const STEEL_ELSEWHERE = 'a1000000-0000-4000-8000-000000000003';
const PULLED = new Date('2026-10-20T08:00:00.000Z');
const NOW = new Date('2026-10-20T09:00:00.000Z');

const site = (id: string, name: string) => ({
  id, org_id: ORG, name, address: 'Pune', status: 'active', latitude: 18.5, longitude: 73.8, geofence_radius_m: 200, approval_status: 'approved',
});
const material = (id: string, siteId: string, name: string) => ({
  material_id: id, site_id: siteId, name, unit: 'bag', low_stock_threshold: null, balance: 40,
});

/** A server where USER_A holds two sites, with one material on each. */
const mirrorSource = (user = USER_A): MirrorSource => {
  const data = {
    sites: [site(SITE, 'Kothrud'), site(SITE_2, 'Baner')],
    materials: [material(CEMENT, SITE, 'Cement'), material(STEEL_ELSEWHERE, SITE_2, 'Steel')],
    roster: [],
    approved_days: [],
    month_entries: [],
    report_status: [],
    advances: [],
    cash_entries: [],
    parties: [],
    party_entries: [],
    payment_requests: [],
    work_items: [],
    expense_heads: [], material_requests: [], store_items: [], store_out: [], work_orders: [], vehicles: [], fuel_stock: [], tasks: [], task_comments: [],
  };
  return { currentUserId: async () => user, fetchPage: async (kind, _u, after) => (after === null ? data[kind] : []) };
};

describe('request store', () => {
  let db: DeviceDb;
  beforeEach(async () => {
    db = await openTestDeviceDb();
    await prepareDeviceDb(db, deviceMigrations);
    await runPull(db, mirrorSource(), { now: () => PULLED });
  });

  const draft = (over: Partial<Parameters<typeof saveRequest>[2]> = {}) => ({
    materialId: CEMENT,
    quantity: '40',
    note: 'For the slab',
    ...over,
  });

  describe('saveRequest', () => {
    it('queues one material_requests record under the signed-in user, with exactly the handler payload', async () => {
      const { recordId } = await saveRequest(db, USER_A, draft(), NOW);

      const rows = await listRecords(db, USER_A, 'material_requests');
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ recordId, status: 'pending' });
      expect(rows[0]!.payload).toEqual({ material_id: CEMENT, quantity: 40, note: 'For the slab' });
    });

    it('moves no stock: no movement is queued and the estimate is not touched', async () => {
      await saveRequest(db, USER_A, draft(), NOW);
      expect(await listRecords(db, USER_A, 'material_transactions')).toEqual([]);
    });

    it('is the signed-in user\'s record only: another user finds nothing of it', async () => {
      await saveRequest(db, USER_A, draft(), NOW);
      expect(await listRecords(db, USER_B, 'material_requests')).toEqual([]);
      expect(await loadSiteRequests(db, USER_B, SITE)).toEqual([]);
    });

    it('refuses what the rules refuse and writes nothing', async () => {
      const bad: [Partial<Parameters<typeof saveRequest>[2]>, string][] = [
        [{ quantity: '0' }, 'quantity_zero'],
        [{ quantity: '-1' }, 'quantity_negative'],
        [{ quantity: '' }, 'quantity_required'],
        [{ note: 'x'.repeat(501) }, 'note_too_long'],
      ];
      for (const [over, code] of bad) {
        await expect(saveRequest(db, USER_A, draft(over), NOW)).rejects.toThrow(expect.objectContaining({ code }));
      }
      expect(await listRecords(db, USER_A, 'material_requests')).toEqual([]);
    });

    it('refuses a material this phone does not hold: a supervisor cannot add one', async () => {
      await expect(
        saveRequest(db, USER_A, draft({ materialId: 'a1000000-0000-4000-8000-0000000000ff' }), NOW),
      ).rejects.toThrow(MovementError);
      expect(await listRecords(db, USER_A, 'material_requests')).toEqual([]);
    });
  });

  describe('loadSiteRequests', () => {
    it('lists this site\'s requests newest first, with the material\'s name and unit', async () => {
      await saveRequest(db, USER_A, draft({ quantity: '10' }), NOW);
      await saveRequest(db, USER_A, draft({ quantity: '20', note: '' }), new Date('2026-10-20T09:30:00.000Z'));

      const got = await loadSiteRequests(db, USER_A, SITE);
      expect(got.map((r) => r.request.quantityMilli)).toEqual([20000, 10000]);
      expect(got[0]).toMatchObject({ materialName: 'Cement', unit: 'bag', status: 'pending' });
    });

    it('leaves out another site\'s requests', async () => {
      await saveRequest(db, USER_A, draft({ materialId: STEEL_ELSEWHERE }), NOW);
      expect(await loadSiteRequests(db, USER_A, SITE)).toEqual([]);
      expect(await loadSiteRequests(db, USER_A, SITE_2)).toHaveLength(1);
    });

    it('shows what the server said: sent once accepted, refused with its reason otherwise', async () => {
      const sent = await saveRequest(db, USER_A, draft({ quantity: '1' }), NOW);
      const refused = await saveRequest(db, USER_A, draft({ quantity: '2' }), NOW);
      await claimBatch(db, USER_A, NOW);
      await applyVerdicts(
        db,
        [
          { entity: 'material_requests', record_id: sent.recordId, verdict: 'accepted', reason: null },
          { entity: 'material_requests', record_id: refused.recordId, verdict: 'rejected', reason: 'permission_denied' },
        ],
        NOW,
      );

      const got = await loadSiteRequests(db, USER_A, SITE);
      expect(got.find((r) => r.recordId === sent.recordId)).toMatchObject({ status: 'synced', reason: null });
      expect(got.find((r) => r.recordId === refused.recordId)).toMatchObject({ status: 'rejected', reason: 'permission_denied' });
    });

    it('skips a row that is not a request, never letting it hide the others', async () => {
      await saveRequest(db, USER_A, draft(), NOW);
      await db.run(
        `insert into outbox (entity, record_id, payload, status, created_at, updated_at, author_id)
         values ('material_requests', 'ffffffff-0000-4000-8000-000000000001', '{"junk":1}', 'pending', ?, ?, ?)`,
        [NOW.toISOString(), NOW.toISOString(), USER_A],
      );
      expect(await loadSiteRequests(db, USER_A, SITE)).toHaveLength(1);
    });
  });

  describe('addRequestPhoto', () => {
    const files = {
      keep: async (_source: string, id: string) => ({ uri: `file:///${id}.jpg`, sizeBytes: 100 }),
      read: async () => new Uint8Array(),
      remove: async () => undefined,
    };

    it('queues one photo with no signal, under the request it belongs to', async () => {
      const { recordId } = await saveRequest(db, USER_A, draft(), NOW);
      const photoId = await addRequestPhoto(db, USER_A, SITE, recordId, 'file:///a.jpg', files, NOW);

      const rows = await listRecords(db, USER_A, 'material_request_photos');
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ recordId: photoId, status: 'pending' });
      expect(rows[0]!.payload).toEqual({
        site_id: SITE,
        request_id: recordId,
        storage_path: `${ORG}/${SITE}/${recordId}/${photoId}.jpg`,
        size_bytes: 100,
        content_type: 'image/jpeg',
      });
      await expect(addRequestPhoto(db, USER_A, SITE, recordId, 'file:///b.jpg', files, NOW)).rejects.toMatchObject({ code: 'too_many' });
    });
  });

  describe('the office answer and the receipt (#476)', () => {
    const ASK = 'c1000000-0000-4000-8000-000000000001';
    const answered = (status: string, over: Record<string, unknown> = {}): MirrorSource => ({
      currentUserId: async () => USER_A,
      fetchPage: async (kind, user, after, limit) => {
        if (kind !== 'material_requests') return mirrorSource().fetchPage(kind, user, after, limit);
        const row = { id: ASK, site_id: SITE, material_id: CEMENT, quantity: 40, note: null, needed_by: '2026-10-25', status, reason: null, requested_at: NOW.toISOString(), material_request_receipts: [], ...over };
        return after === null ? [row] : [];
      },
    });

    it('saves the needed-by day offline', async () => {
      await saveRequest(db, USER_A, draft({ neededBy: '2026-10-25' }), NOW);
      expect((await listRecords(db, USER_A, 'material_requests'))[0]!.payload).toMatchObject({ needed_by: '2026-10-25' });
    });

    it.each(['pending', 'approved', 'sent', 'rejected'])('shows %s as the last pull saw it', async (status) => {
      await runPull(db, answered(status), { now: () => NOW });
      expect(await loadSiteRequests(db, USER_A, SITE)).toMatchObject([{ recordId: ASK, decision: status, received: false }]);
    });

    it('queues the receipt link and shows the request received at once', async () => {
      await runPull(db, answered('sent'), { now: () => NOW });
      await linkReceipt(db, USER_A, SITE, ASK, 'd1000000-0000-4000-8000-000000000001', NOW);
      expect((await listRecords(db, USER_A, 'material_request_receipts'))[0]!.payload).toEqual({
        site_id: SITE,
        request_id: ASK,
        transaction_id: 'd1000000-0000-4000-8000-000000000001',
      });
      expect((await loadSiteRequests(db, USER_A, SITE))[0]).toMatchObject({ received: true });
    });

    it('shows a request the server holds a receipt for as received', async () => {
      await runPull(db, answered('approved', { material_request_receipts: [{ id: 'x' }] }), { now: () => NOW });
      expect((await loadSiteRequests(db, USER_A, SITE))[0]).toMatchObject({ received: true });
    });
  });
});
