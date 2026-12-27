import type { DeviceDb } from '../../db/device-db';
import { deviceMigrations } from '../../db/migrations';
import { prepareDeviceDb } from '../../db/prepare-device-db';
import { openTestDeviceDb } from '../../db/test-support/sqljs-device-db';
import { loadSiteParties, saveRequest } from '../../party/party-store';
import { readAmountsHidden, runPull, type MirrorSource } from '../pull';
import { SyncTransportError } from '../sender';

// ADR-089: a user whose amounts are hidden keeps no money on the phone, and can still record.

jest.mock('expo-crypto', () => ({ randomUUID: () => 'eeeeeeee-0000-4000-8000-000000000001' }));

const USER = '11111111-0000-4000-8000-00000000000a';
const ORG = '0a0a0a0a-0000-4000-8000-0000000000a1';
const SITE = '51000000-0000-4000-8000-000000000001';
const PARTY = 'd1000000-0000-4000-8000-000000000001';
const BILL = 'e1000000-0000-4000-8000-000000000001';

/** A server that still returns the bill, so the test proves the phone drops it itself. */
function source(canSeeAmounts?: MirrorSource['canSeeAmounts']): MirrorSource {
  const data: Record<string, unknown[]> = {
    sites: [{ id: SITE, org_id: ORG, name: 'Kothrud', address: 'Pune', status: 'active', latitude: 18.5, longitude: 73.8, geofence_radius_m: 200, approval_status: 'approved' }],
    parties: [{ id: PARTY, org_id: ORG, name: 'Sharma Traders' }],
    party_entries: [{ id: BILL, site_id: SITE, party_id: PARTY, entry_date: '2026-12-10', kind: 'bill', amount_paise: 500000, note: null, reverses_id: null }],
  };
  return { currentUserId: async () => USER, fetchPage: async (kind, _u, after) => (after === null ? (data[kind] ?? []) : []), canSeeAmounts };
}

describe('hidden amounts', () => {
  let db: DeviceDb;
  const lines = async () => (await loadSiteParties(db, USER, SITE)).lines;

  beforeEach(async () => {
    db = await openTestDeviceDb();
    await prepareDeviceDb(db, deviceMigrations);
    await runPull(db, source(async () => true));
  });

  it('drops the cached money, and keeps the party names', async () => {
    expect(await lines()).toHaveLength(1);
    await runPull(db, source(async () => false));

    expect(await readAmountsHidden(db, USER)).toBe(true);
    expect(await lines()).toHaveLength(0);
    expect((await loadSiteParties(db, USER, SITE)).parties.map((p) => p.name)).toEqual(['Sharma Traders']);
  });

  it('keeps the last answer when the server cannot be asked', async () => {
    await runPull(db, source(async () => false));
    await runPull(db, source(async () => { throw new SyncTransportError('network'); }));

    expect(await readAmountsHidden(db, USER)).toBe(true);
    expect(await lines()).toHaveLength(0);
  });

  it('lets a payment be asked for, since only the server holds what is owed', async () => {
    await runPull(db, source(async () => false));

    await expect(saveRequest(db, USER, SITE, { partyId: PARTY, amount: '100', note: '' })).resolves.toBeDefined();
  });

  it('shows amounts again when the owner switches them back on', async () => {
    await runPull(db, source(async () => false));
    await runPull(db, source(async () => true));

    expect(await readAmountsHidden(db, USER)).toBe(false);
    expect(await lines()).toHaveLength(1);
  });
});
