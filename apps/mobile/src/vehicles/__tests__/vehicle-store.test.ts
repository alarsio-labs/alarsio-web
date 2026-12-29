import type { DeviceDb } from '../../db/device-db';
import { deviceMigrations } from '../../db/migrations';
import { prepareDeviceDb } from '../../db/prepare-device-db';
import { openTestDeviceDb } from '../../db/test-support/sqljs-device-db';
import { addMoneyPhoto, listMoneyPhotos } from '../../party/money-photo';
import type { PhotoFiles } from '../../reports/photo-store';
import { applyVerdicts, claimBatch, getStatus, listRecords, requeueModuleOff } from '../../sync/outbox';
import { runPull, type MirrorSource } from '../../sync/pull';
import { loadSiteVehicles, saveFuelIssue, saveFuelPurchase, saveVehicleDay } from '../vehicle-store';
import { VehicleError } from '../vehicles';

jest.mock('expo-crypto', () => {
  let n = 0;
  return { randomUUID: () => `eeeeeeee-0000-4000-8000-${String((n += 1)).padStart(12, '0')}` };
});

const USER = '11111111-0000-4000-8000-00000000000a';
const ORG = '0a0a0a0a-0000-4000-8000-0000000000a1';
const SITE = '51000000-0000-4000-8000-000000000001';
const JCB = 'a1000000-0000-4000-8000-000000000001';
const PUMP = 'b1000000-0000-4000-8000-000000000001';
const NOW = new Date('2026-12-29T06:00:00Z');

const source: MirrorSource = {
  currentUserId: async () => USER,
  fetchPage: async (kind, _user, after) => {
    if (after !== null) return [];
    if (kind === 'sites') {
      return [{ id: SITE, org_id: ORG, name: 'Kothrud', address: 'Pune', status: 'active', latitude: 18.5, longitude: 73.8, geofence_radius_m: 200, approval_status: 'approved' }];
    }
    if (kind === 'vehicles') return [{ id: JCB, site_id: SITE, name: 'JCB', number: 'MH12 AB 1', rate_unit: 'hour', meter: 'hour' }];
    if (kind === 'fuel_stock') return [{ site_id: SITE, in_litres: 100, out_litres: 40.5 }];
    if (kind === 'parties') return [{ id: PUMP, org_id: ORG, name: 'HP Pump' }];
    return [];
  },
  moduleOn: async () => true,
};

const day = (quantity: string) => ({ vehicleId: JCB, quantity, meter: '1250.5', note: ' ', workDate: '2026-12-29' });
const purchase = { partyId: PUMP, litres: '50', amount: '4500.50', note: '', entryDate: '2026-12-29' };
const files: PhotoFiles = {
  keep: async (_uri, id) => ({ uri: `file:///${id}.jpg`, sizeBytes: 1000 }),
  read: async () => new Uint8Array(),
  remove: async () => undefined,
};

describe('vehicles and fuel on the phone (#480)', () => {
  let db: DeviceDb;
  const load = () => loadSiteVehicles(db, USER, SITE);

  beforeEach(async () => {
    db = await openTestDeviceDb();
    await prepareDeviceDb(db, deviceMigrations);
    await runPull(db, source);
  });

  it('saves a day with no signal and refuses a second mark past the limit', async () => {
    await saveVehicleDay(db, USER, SITE, day('20'), NOW);
    await expect(saveVehicleDay(db, USER, SITE, day('4.5'), NOW)).rejects.toMatchObject({ code: 'already_marked' });
    await expect(saveVehicleDay(db, USER, SITE, day('0'), NOW)).rejects.toThrow(VehicleError);
    const [record] = await listRecords(db, USER, 'vehicle_days', { siteId: SITE });
    expect(record?.payload).toMatchObject({ vehicle_id: JCB, quantity: 20, meter: 1250.5, note: null });
  });

  it('adds unsent fuel to the pulled stock, even below zero', async () => {
    await saveFuelPurchase(db, USER, SITE, purchase, NOW);
    await saveFuelIssue(db, USER, SITE, { vehicleId: JCB, litres: '200.25', note: '', entryDate: '2026-12-29' }, NOW);
    expect(await load()).toMatchObject({ inCenti: 15000, outCenti: 24075 });
    expect((await load()).entries.map((e) => e.type).sort()).toEqual(['issue', 'purchase']);
    const records = await listRecords(db, USER, 'fuel_movements', { siteId: SITE });
    expect(records.map((r) => (r.payload as { amount_paise: number | null }).amount_paise).sort()).toEqual([450050, null]);
  });

  it('refuses a supplier and a vehicle it does not hold', async () => {
    await expect(saveFuelPurchase(db, USER, SITE, { ...purchase, partyId: ORG }, NOW)).rejects.toMatchObject({ code: 'party_required' });
    await expect(saveFuelIssue(db, USER, SITE, { vehicleId: ORG, litres: '1', note: '', entryDate: '2026-12-29' }, NOW)).rejects.toMatchObject({ code: 'not_found' });
    expect(await listRecords(db, USER, 'fuel_movements', { siteId: SITE })).toHaveLength(0);
  });

  it('keeps the bill photo with the purchase', async () => {
    const id = await saveFuelPurchase(db, USER, SITE, purchase, NOW);
    await addMoneyPhoto(db, USER, SITE, 'fuel', id, 'file:///a.jpg', files, NOW);
    expect((await listMoneyPhotos(db, USER))[id]).toHaveLength(1);
    const [photo] = await listRecords(db, USER, 'money_photos', { siteId: SITE });
    expect(photo?.payload).toMatchObject({ bill_id: id, request_id: null });
  });

  it('keeps a day refused while the module was off, and sends it again once it is on', async () => {
    const recordId = await saveVehicleDay(db, USER, SITE, day('2'), NOW);
    await claimBatch(db, USER);
    await applyVerdicts(db, [{ entity: 'vehicle_days', record_id: recordId, verdict: 'rejected', reason: 'module_off' }]);
    await requeueModuleOff(db, USER, NOW);
    expect((await getStatus(db, 'vehicle_days', recordId))?.status).toBe('pending');
  });
});
