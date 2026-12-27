import type { DeviceDb } from '../../db/device-db';
import { deviceMigrations } from '../../db/migrations';
import { prepareDeviceDb } from '../../db/prepare-device-db';
import { openTestDeviceDb } from '../../db/test-support/sqljs-device-db';
import { readParties, readSitePartyEntries, runPull, type MirrorKind, type MirrorSource } from '../pull';
import { SyncTransportError } from '../sender';

// ADR-085: the party mirrors, read from party_directory and party_ledger_lines under RLS.

const USER_A = '11111111-0000-4000-8000-00000000000a';
const USER_B = '22222222-0000-4000-8000-00000000000b';
const T0 = new Date('2026-12-17T08:00:00.000Z');
const ID = (prefix: string, n: number) => `${prefix}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ORG = '0a0a0a0a-0000-4000-8000-0000000000a1';
const SITE_1 = ID('51000000', 1);
const SITE_2 = ID('51000000', 2);
const SHARMA = ID('d1000000', 1);
const GUPTA = ID('d1000000', 2);

type Rows = Record<string, unknown>[];

const site = (id: string) => ({
  id, org_id: ORG, name: 'Site', address: 'Lucknow', status: 'active', latitude: 26.9, longitude: 80.9, geofence_radius_m: 200, approval_status: 'approved',
});

let n = 0;
const entryRow = (over: Record<string, unknown> = {}) => ({
  id: ID('e1000000', (n += 1)), site_id: SITE_1, party_id: SHARMA, entry_date: '2026-12-10', kind: 'bill', amount_paise: 50000, note: null, reverses_id: null, ...over,
});

function fakeSource(data: Partial<Record<MirrorKind, Rows>>, user: string | null = USER_A) {
  const state = { user, data, failParties: false };
  const source: MirrorSource = {
    currentUserId: async () => state.user,
    fetchPage: async (kind, _userId, after, limit) => {
      if (state.failParties && (kind === 'parties' || kind === 'party_entries')) throw new SyncTransportError('network');
      return [...(state.data[kind] ?? [])]
        .sort((a, b) => String(a.id).localeCompare(String(b.id)))
        .filter((r) => after === null || String(r.id) > after)
        .slice(0, limit);
    },
  };
  return { source, state };
}

describe('party mirrors (ADR-085)', () => {
  let db: DeviceDb;
  const parties = [{ id: SHARMA, org_id: ORG, name: 'Sharma Traders' }, { id: GUPTA, org_id: ORG, name: 'gupta cement' }];
  const pull = async (entries: Rows, user: string | null = USER_A) =>
    runPull(db, fakeSource({ sites: [site(SITE_1)], parties, party_entries: entries }, user).source, { now: () => T0 });

  beforeEach(async () => {
    n = 0;
    db = await openTestDeviceDb();
    await prepareDeviceDb(db, deviceMigrations);
  });

  it("shows nothing before a pull, or from another user's mirror", async () => {
    expect(await readParties(db, USER_A)).toEqual([]);
    await pull([entryRow()]);
    expect(await readParties(db, USER_B)).toEqual([]);
    expect(await readSitePartyEntries(db, USER_B, SITE_1)).toEqual([]);
  });

  it('returns the parties by name, ignoring letter case', async () => {
    await pull([]);
    expect((await readParties(db, USER_A)).map((p) => p.name)).toEqual(['gupta cement', 'Sharma Traders']);
  });

  it('returns the bills of a site, newest day first, with a cancellation pointing at its bill', async () => {
    const first = entryRow({ entry_date: '2026-12-02', note: 'Cement' });
    const second = entryRow({ entry_date: '2026-12-09' });
    const cancel = entryRow({ entry_date: '2026-12-09', reverses_id: first.id });
    await pull([first, second, cancel]);

    const rows = await readSitePartyEntries(db, USER_A, SITE_1);

    expect(rows.map((r) => [r.id, r.entryDate, r.reversesId])).toEqual([
      [second.id, '2026-12-09', null],
      [cancel.id, '2026-12-09', first.id],
      [first.id, '2026-12-02', null],
    ]);
    expect(rows.find((r) => r.id === first.id)).toMatchObject({ amountPaise: 50000, note: 'Cement', partyId: SHARMA, kind: 'bill' });
  });

  it('keeps a bill of any age, not a month of them', async () => {
    await pull([entryRow({ entry_date: '2025-01-05' })]);
    expect(await readSitePartyEntries(db, USER_A, SITE_1)).toHaveLength(1);
  });

  it('drops bills of a site the phone does not hold', async () => {
    await pull([entryRow(), entryRow({ site_id: SITE_2 })]);
    expect(await readSitePartyEntries(db, USER_A, SITE_2)).toEqual([]);
    expect(await readSitePartyEntries(db, USER_A, SITE_1)).toHaveLength(1);
  });

  it('holds more rows than one insert chunk', async () => {
    await pull(Array.from({ length: 250 }, () => entryRow()));
    expect(await readSitePartyEntries(db, USER_A, SITE_1)).toHaveLength(250);
  });

  it('keeps the old rows when the fetch fails for the same user', async () => {
    await pull([entryRow()]);
    const { source, state } = fakeSource({ sites: [site(SITE_1)] });
    state.failParties = true;

    const result = await runPull(db, source, { now: () => T0 });

    expect(result.kind).toBe('done');
    expect(await readParties(db, USER_A)).toHaveLength(2);
    expect(await readSitePartyEntries(db, USER_A, SITE_1)).toHaveLength(1);
  });

  it('drops the old rows when the fetch fails for another user', async () => {
    await pull([entryRow()]);
    const { source, state } = fakeSource({ sites: [site(SITE_1)] }, USER_B);
    state.failParties = true;

    await runPull(db, source, { now: () => T0 });

    expect(await readParties(db, USER_A)).toEqual([]);
    expect(await readParties(db, USER_B)).toEqual([]);
    expect(await readSitePartyEntries(db, USER_B, SITE_1)).toEqual([]);
  });

  it.each([
    ['a zero amount', { amount_paise: 0 }],
    ['an unknown kind', { kind: 'gift' }],
    ['an impossible day', { entry_date: '2026-02-30' }],
    ['no party', { party_id: null }],
  ])('keeps the old rows, and does not fail the pull, for %s', async (_name, bad) => {
    await pull([entryRow()]);

    const result = await pull([entryRow(bad)]);

    expect(result.kind).toBe('done');
    expect(await readSitePartyEntries(db, USER_A, SITE_1)).toHaveLength(1);
    expect(await readParties(db, USER_A)).toHaveLength(2);
  });

  it('keeps the old rows for a party with a blank name', async () => {
    await pull([entryRow()]);
    const { source } = fakeSource({ sites: [site(SITE_1)], parties: [{ id: SHARMA, org_id: ORG, name: '  ' }], party_entries: [] });

    expect((await runPull(db, source, { now: () => T0 })).kind).toBe('done');
    expect(await readParties(db, USER_A)).toHaveLength(2);
  });
});
