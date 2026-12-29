import type { DeviceDb } from '../../db/device-db';
import { deviceMigrations } from '../../db/migrations';
import { prepareDeviceDb } from '../../db/prepare-device-db';
import { openTestDeviceDb } from '../../db/test-support/sqljs-device-db';
import { applyVerdicts, claimBatch, getStatus, listRecords, requeueModuleOff } from '../../sync/outbox';
import { runPull, type MirrorSource } from '../../sync/pull';
import { StoreError } from '../store';
import { loadSiteStore, saveIssue, saveReturn } from '../store-store';

jest.mock('expo-crypto', () => {
  let n = 0;
  return { randomUUID: () => `eeeeeeee-0000-4000-8000-${String((n += 1)).padStart(12, '0')}` };
});

const USER = '11111111-0000-4000-8000-00000000000a';
const ORG = '0a0a0a0a-0000-4000-8000-0000000000a1';
const SITE = '51000000-0000-4000-8000-000000000001';
const DRILL = 'a1000000-0000-4000-8000-000000000001';
const TODAY = '2026-12-29';
const NOW = new Date('2026-12-29T06:00:00Z');

const source: MirrorSource = {
  currentUserId: async () => USER,
  fetchPage: async (kind, _user, after) => {
    if (after !== null) return [];
    if (kind === 'sites') {
      return [{ id: SITE, org_id: ORG, name: 'Kothrud', address: 'Pune', status: 'active', latitude: 18.5, longitude: 73.8, geofence_radius_m: 200, approval_status: 'approved' }];
    }
    if (kind === 'store_items') return [{ item_id: DRILL, site_id: SITE, name: 'Drill', min_quantity: 2, in_stock: 3 }];
    return [];
  },
  moduleOn: async () => true,
};

const issue = (quantity: string, holderName = 'Ramesh') => ({ itemId: DRILL, quantity, holderName, workerId: null, dueOn: TODAY, occurredOn: TODAY });

describe('store on the phone (#479)', () => {
  let db: DeviceDb;
  const load = () => loadSiteStore(db, USER, SITE);

  beforeEach(async () => {
    db = await openTestDeviceDb();
    await prepareDeviceDb(db, deviceMigrations);
    await runPull(db, source);
  });

  it('issues and returns with no signal, and flags an item below its minimum', async () => {
    const issueId = await saveIssue(db, USER, SITE, issue('2'), NOW);
    expect((await load()).items).toMatchObject([{ inStock: 1, low: true }]);
    expect((await load()).out).toMatchObject([{ issueId, holderName: 'Ramesh', quantity: 2, waiting: true }]);

    await saveReturn(db, USER, SITE, { issueId, quantity: '1', condition: 'damaged', occurredOn: TODAY }, NOW);
    expect((await load()).items).toMatchObject([{ inStock: 2, low: false }]);
    expect((await load()).out).toMatchObject([{ quantity: 1 }]);

    // A lost item is no longer out, and does not come back.
    await saveReturn(db, USER, SITE, { issueId, quantity: '1', condition: 'lost', occurredOn: TODAY }, NOW);
    expect((await load()).items).toMatchObject([{ inStock: 2 }]);
    expect((await load()).out).toEqual([]);
    expect(await listRecords(db, USER, 'store_movements', { siteId: SITE })).toHaveLength(3);
  });

  it('refuses a missing name, a bad count and returning more than is out', async () => {
    await expect(saveIssue(db, USER, SITE, issue('1', '  '), NOW)).rejects.toThrow(StoreError);
    await expect(saveIssue(db, USER, SITE, issue('0'), NOW)).rejects.toThrow(StoreError);
    const issueId = await saveIssue(db, USER, SITE, issue('1'), NOW);
    await expect(saveReturn(db, USER, SITE, { issueId, quantity: '2', condition: 'good', occurredOn: TODAY }, NOW)).rejects.toThrow(StoreError);
    expect(await listRecords(db, USER, 'store_movements', { siteId: SITE })).toHaveLength(1);
  });

  it('keeps a record refused while the store was off, and sends it again once it is on', async () => {
    const recordId = await saveIssue(db, USER, SITE, issue('1'), NOW);
    await claimBatch(db, USER);
    await applyVerdicts(db, [{ entity: 'store_movements', record_id: recordId, verdict: 'rejected', reason: 'module_off' }]);
    expect((await getStatus(db, 'store_movements', recordId))?.status).toBe('rejected');
    await requeueModuleOff(db, USER, NOW);
    expect((await getStatus(db, 'store_movements', recordId))?.status).toBe('pending');
  });
});
