import type { DeviceDb } from '../../db/device-db';
import { deviceMigrations } from '../../db/migrations';
import { prepareDeviceDb } from '../../db/prepare-device-db';
import { openTestDeviceDb } from '../../db/test-support/sqljs-device-db';
import { listMoneyPhotos } from '../../party/money-photo';
import { PhotoError } from '../../reports/photo';
import type { PhotoFiles } from '../../reports/photo-store';
import { applyVerdicts, claimBatch, getStatus, listRecords, requeueModuleOff } from '../../sync/outbox';
import { runPull, type MirrorSource } from '../../sync/pull';
import { WorkError } from '../work';
import { addWorkPhoto, loadSiteWork, saveWork, WORK_PHOTOS } from '../work-store';

jest.mock('expo-crypto', () => {
  let n = 0;
  return { randomUUID: () => `eeeeeeee-0000-4000-8000-${String((n += 1)).padStart(12, '0')}` };
});

const USER = '11111111-0000-4000-8000-00000000000a';
const ORG = '0a0a0a0a-0000-4000-8000-0000000000a1';
const SITE = '51000000-0000-4000-8000-000000000001';
const ORDER = 'a1000000-0000-4000-8000-000000000001';
const NOW = new Date('2026-12-29T06:00:00Z');

const source: MirrorSource = {
  currentUserId: async () => USER,
  fetchPage: async (kind, _user, after) => {
    if (after !== null) return [];
    if (kind === 'sites') {
      return [{ id: SITE, org_id: ORG, name: 'Kothrud', address: 'Pune', status: 'active', latitude: 18.5, longitude: 73.8, geofence_radius_m: 200, approval_status: 'approved' }];
    }
    if (kind === 'work_orders') {
      return [{ id: ORDER, site_id: SITE, subcontractor_name: 'Ravi', work_type: 'Plaster', unit: 'sqm', quantity: 100, done_quantity: 90.5 }];
    }
    return [];
  },
  moduleOn: async () => true,
};

const draft = (quantity: string) => ({ orderId: ORDER, quantity, note: ' ', entryDate: '2026-12-29' });
const files: PhotoFiles = {
  keep: async (_uri, id) => ({ uri: `file:///${id}.jpg`, sizeBytes: 1000 }),
  read: async () => new Uint8Array(),
  remove: async () => undefined,
};

describe('subcontractor work on the phone (#478)', () => {
  let db: DeviceDb;
  const load = () => loadSiteWork(db, USER, SITE);

  beforeEach(async () => {
    db = await openTestDeviceDb();
    await prepareDeviceDb(db, deviceMigrations);
    await runPull(db, source);
  });

  it('saves work with no signal and adds it to the order, even above the quantity', async () => {
    await saveWork(db, USER, SITE, draft('10.25'), NOW);
    expect((await load()).orders).toMatchObject([{ doneMilli: 100750, quantityMilli: 100000 }]);
    expect((await load()).entries).toMatchObject([{ quantity: 10.25, status: 'pending' }]);
    const [record] = await listRecords(db, USER, 'work_entries', { siteId: SITE });
    expect(record?.payload).toMatchObject({ work_order_id: ORDER, quantity: 10.25, note: null });
  });

  it('refuses a bad quantity and an order it does not hold', async () => {
    await expect(saveWork(db, USER, SITE, draft('0'), NOW)).rejects.toThrow(WorkError);
    await expect(saveWork(db, USER, SITE, draft('1.2345'), NOW)).rejects.toThrow(WorkError);
    await expect(saveWork(db, USER, SITE, { ...draft('1'), orderId: ORG }, NOW)).rejects.toThrow(WorkError);
    expect(await listRecords(db, USER, 'work_entries', { siteId: SITE })).toHaveLength(0);
  });

  it('takes up to three photos for an entry saved here', async () => {
    const entry = await saveWork(db, USER, SITE, draft('1'), NOW);
    for (let i = 0; i < 3; i += 1) await addWorkPhoto(db, USER, SITE, entry, 'file:///a.jpg', files, NOW);
    await expect(addWorkPhoto(db, USER, SITE, entry, 'file:///a.jpg', files, NOW)).rejects.toThrow(PhotoError);
    await expect(addWorkPhoto(db, USER, SITE, ORDER, 'file:///a.jpg', files, NOW)).rejects.toThrow(PhotoError);
    expect((await listMoneyPhotos(db, USER, WORK_PHOTOS))[entry]).toHaveLength(3);
  });

  it('keeps an entry refused while the module was off, and sends it again once it is on', async () => {
    const recordId = await saveWork(db, USER, SITE, draft('1'), NOW);
    await claimBatch(db, USER);
    await applyVerdicts(db, [{ entity: 'work_entries', record_id: recordId, verdict: 'rejected', reason: 'module_off' }]);
    await requeueModuleOff(db, USER, NOW);
    expect((await getStatus(db, 'work_entries', recordId))?.status).toBe('pending');
  });
});
