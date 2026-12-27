import type { DeviceDb } from '../../db/device-db';
import { deviceMigrations } from '../../db/migrations';
import { prepareDeviceDb } from '../../db/prepare-device-db';
import { openTestDeviceDb } from '../../db/test-support/sqljs-device-db';
import { readSitePaymentRequests, runPull, type MirrorKind, type MirrorSource } from '../pull';
import { SyncTransportError } from '../sender';

// ADR-085: the payment request mirror, read from payment_requests under RLS.

const USER_A = '11111111-0000-4000-8000-00000000000a';
const USER_B = '22222222-0000-4000-8000-00000000000b';
const T0 = new Date('2026-12-17T08:00:00.000Z');
const ID = (prefix: string, n: number) => `${prefix}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ORG = '0a0a0a0a-0000-4000-8000-0000000000a1';
const SITE_1 = ID('51000000', 1);
const SITE_2 = ID('51000000', 2);
const SHARMA = ID('d1000000', 1);

type Rows = Record<string, unknown>[];

const site = (id: string) => ({
  id, org_id: ORG, name: 'Site', address: 'Lucknow', status: 'active', latitude: 26.9, longitude: 80.9, geofence_radius_m: 200, approval_status: 'approved',
});

let n = 0;
const requestRow = (over: Record<string, unknown> = {}) => ({
  id: ID('f1000000', (n += 1)), site_id: SITE_1, party_id: SHARMA, amount_paise: 50000, note: null, status: 'pending', reason: null, cash_entry_id: null,
  requested_at: `2026-12-1${n % 10}T08:00:00Z`, ...over,
});

function fakeSource(data: Partial<Record<MirrorKind, Rows>>, user: string | null = USER_A) {
  const state = { user, data, failRequests: false };
  const source: MirrorSource = {
    currentUserId: async () => state.user,
    fetchPage: async (kind, _userId, after, limit) => {
      if (state.failRequests && kind === 'payment_requests') throw new SyncTransportError('network');
      return [...(state.data[kind] ?? [])]
        .sort((a, b) => String(a.id).localeCompare(String(b.id)))
        .filter((r) => after === null || String(r.id) > after)
        .slice(0, limit);
    },
  };
  return { source, state };
}

describe('payment request mirror (ADR-085)', () => {
  let db: DeviceDb;
  const pull = async (requests: Rows, user: string | null = USER_A) =>
    runPull(db, fakeSource({ sites: [site(SITE_1)], payment_requests: requests }, user).source, { now: () => T0 });

  beforeEach(async () => {
    n = 0;
    db = await openTestDeviceDb();
    await prepareDeviceDb(db, deviceMigrations);
  });

  it("shows nothing before a pull, or from another user's mirror", async () => {
    expect(await readSitePaymentRequests(db, USER_A, SITE_1)).toEqual([]);
    await pull([requestRow()]);
    expect(await readSitePaymentRequests(db, USER_B, SITE_1)).toEqual([]);
  });

  it('returns the requests of a site, newest first, with the office answer and the decline reason', async () => {
    const asked = requestRow({ requested_at: '2026-12-10T08:00:00Z' });
    const declined = requestRow({ requested_at: '2026-12-12T08:00:00Z', status: 'declined', reason: 'Not agreed' });
    await pull([asked, declined]);

    const rows = await readSitePaymentRequests(db, USER_A, SITE_1);

    expect(rows.map((r) => [r.id, r.status, r.reason])).toEqual([
      [declined.id, 'declined', 'Not agreed'],
      [asked.id, 'pending', null],
    ]);
    expect(rows[1]).toMatchObject({ amountPaise: 50000, partyId: SHARMA, siteId: SITE_1, note: null });
  });

  it('drops requests of a site the phone does not hold', async () => {
    await pull([requestRow(), requestRow({ site_id: SITE_2 })]);
    expect(await readSitePaymentRequests(db, USER_A, SITE_2)).toEqual([]);
    expect(await readSitePaymentRequests(db, USER_A, SITE_1)).toHaveLength(1);
  });

  it('holds more rows than one insert chunk', async () => {
    await pull(Array.from({ length: 250 }, () => requestRow()));
    expect(await readSitePaymentRequests(db, USER_A, SITE_1)).toHaveLength(250);
  });

  it('keeps the old rows when the fetch fails for the same user, and an old server sends none', async () => {
    await pull([requestRow()]);
    const { source, state } = fakeSource({ sites: [site(SITE_1)] });
    state.failRequests = true;

    expect((await runPull(db, source, { now: () => T0 })).kind).toBe('done');
    expect(await readSitePaymentRequests(db, USER_A, SITE_1)).toHaveLength(1);
  });

  it('drops the old rows when the fetch fails for another user', async () => {
    await pull([requestRow()]);
    const { source, state } = fakeSource({ sites: [site(SITE_1)] }, USER_B);
    state.failRequests = true;

    await runPull(db, source, { now: () => T0 });

    expect(await readSitePaymentRequests(db, USER_A, SITE_1)).toEqual([]);
    expect(await readSitePaymentRequests(db, USER_B, SITE_1)).toEqual([]);
  });

  it.each([
    ['a zero amount', { amount_paise: 0 }],
    ['an unknown decision', { status: 'approved' }],
    ['no party', { party_id: null }],
    ['no time', { requested_at: null }],
  ])('keeps the old rows, and does not fail the pull, for %s', async (_name, bad) => {
    await pull([requestRow()]);

    const result = await pull([requestRow(bad)]);

    expect(result.kind).toBe('done');
    expect(await readSitePaymentRequests(db, USER_A, SITE_1)).toHaveLength(1);
  });
});
