import type { DeviceDb } from '../../db/device-db';
import { deviceMigrations } from '../../db/migrations';
import { prepareDeviceDb } from '../../db/prepare-device-db';
import { openTestDeviceDb } from '../../db/test-support/sqljs-device-db';
import { applyVerdicts, claimBatch, enqueue, getStatus, requeueModuleOff } from '../outbox';
import { clearMirrors, readModuleOn, runPull, type MirrorSource } from '../pull';
import { SESSION_CHANGED, SyncTransportError } from '../sender';

// ADR-092: an add-on shows only where the owner has it on, and a refused record waits on the phone.

const USER = '11111111-0000-4000-8000-00000000000a';
const OTHER = '22222222-0000-4000-8000-00000000000b';
const ORG_ON = '0a0a0a0a-0000-4000-8000-0000000000a1';
const ORG_OFF = '0b0b0b0b-0000-4000-8000-0000000000b1';
const SITE_ON = '51000000-0000-4000-8000-000000000001';
const SITE_OFF = '51000000-0000-4000-8000-000000000002';
const CEMENT = 'a1000000-0000-4000-8000-000000000001';
const SAND = 'a1000000-0000-4000-8000-000000000002';

const site = (id: string, orgId: string) => ({
  id, org_id: orgId, name: 'Kothrud', address: 'Pune', status: 'active', latitude: 18.5, longitude: 73.8, geofence_radius_m: 200, approval_status: 'approved',
});
const material = (id: string, siteId: string) => ({ material_id: id, site_id: siteId, name: 'Cement', unit: 'bag', low_stock_threshold: null, balance: 40 });

function source(moduleOn?: MirrorSource['moduleOn'], user = USER): MirrorSource {
  const data: Record<string, unknown[]> = {
    sites: [site(SITE_ON, ORG_ON), site(SITE_OFF, ORG_OFF)],
    materials: [material(CEMENT, SITE_ON), material(SAND, SITE_OFF)],
  };
  return { currentUserId: async () => user, fetchPage: async (kind, _u, after) => (after === null ? (data[kind] ?? []) : []), moduleOn };
}
const onlyFirst: MirrorSource['moduleOn'] = async (_u, orgId) => orgId === ORG_ON;
const offline: MirrorSource['moduleOn'] = async () => {
  throw new SyncTransportError('network');
};

describe('module switches on the phone', () => {
  let db: DeviceDb;
  const isOn = (orgId: string, user = USER) => readModuleOn(db, user, orgId, 'material_requests');

  beforeEach(async () => {
    db = await openTestDeviceDb();
    await prepareDeviceDb(db, deviceMigrations);
  });

  it('hides an add-on until the server has answered', async () => {
    expect(await isOn(ORG_ON)).toBe(false);
    await runPull(db, source(offline));
    expect(await isOn(ORG_ON)).toBe(false);
    await runPull(db, source());
    expect(await isOn(ORG_ON)).toBe(false);
    expect(await readModuleOn(db, USER, null, 'material_requests')).toBe(false);
  });

  it('shows it only in the organisation that has it on, and only to the user who pulled', async () => {
    await runPull(db, source(onlyFirst));
    expect(await isOn(ORG_ON)).toBe(true);
    expect(await isOn(ORG_OFF)).toBe(false);
    expect(await isOn(ORG_ON, OTHER)).toBe(false);
  });

  it('keeps the last answer when the server cannot be asked, and drops it when it says off', async () => {
    await runPull(db, source(onlyFirst));
    expect(await runPull(db, source(offline))).toMatchObject({ kind: 'done' });
    expect(await isOn(ORG_ON)).toBe(true);
    await runPull(db, source(async () => false));
    expect(await isOn(ORG_ON)).toBe(false);
  });

  it("never keeps another user's answer, or any after sign-out", async () => {
    await runPull(db, source(onlyFirst));
    await runPull(db, source(offline, OTHER));
    expect(await isOn(ORG_ON, OTHER)).toBe(false);

    await runPull(db, source(onlyFirst));
    await clearMirrors(db);
    expect(await db.all(`select 1 from mirror_modules`)).toEqual([]);
  });

  it('stops the pull when the session changed while asking', async () => {
    const changed: MirrorSource['moduleOn'] = async () => {
      throw new SyncTransportError(SESSION_CHANGED);
    };
    expect(await runPull(db, source(changed))).toEqual({ kind: 'failed', reason: SESSION_CHANGED });
  });

  describe('a record refused because the module was off', () => {
    const REFUSED = '00000000-0000-4000-8000-000000000001';
    const ELSEWHERE = '00000000-0000-4000-8000-000000000002';
    const OTHER_REASON = '00000000-0000-4000-8000-000000000003';
    const status = async (recordId: string) => (await getStatus(db, 'material_requests', recordId))?.status;

    beforeEach(async () => {
      for (const [recordId, materialId] of [[REFUSED, CEMENT], [ELSEWHERE, SAND], [OTHER_REASON, CEMENT]] as const) {
        await enqueue(db, { entity: 'material_requests', recordId, authorId: USER, payload: { material_id: materialId, quantity: 5 } });
      }
      await claimBatch(db, USER);
      await applyVerdicts(
        db,
        [[REFUSED, 'module_off'], [ELSEWHERE, 'module_off'], [OTHER_REASON, 'invalid_input']].map(([id, reason]) => ({
          entity: 'material_requests', record_id: id!, verdict: 'rejected' as const, reason: reason!,
        })),
      );
    });

    it('stays refused on the phone while the module is off', async () => {
      await runPull(db, source(async () => false));
      expect(await requeueModuleOff(db, USER)).toBe(0);
      expect(await status(REFUSED)).toBe('rejected');
    });

    it('is sent again once on, but not one from elsewhere, for another reason, or by another user', async () => {
      await runPull(db, source(onlyFirst));
      expect(await requeueModuleOff(db, OTHER)).toBe(0);
      expect(await requeueModuleOff(db, USER)).toBe(1);
      expect(await status(REFUSED)).toBe('pending');
      expect(await status(ELSEWHERE)).toBe('rejected');
      expect(await status(OTHER_REASON)).toBe('rejected');
    });
  });
});
