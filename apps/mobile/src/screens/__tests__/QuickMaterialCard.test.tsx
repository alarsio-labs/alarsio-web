import { configure, fireEvent, render, screen } from '@testing-library/react-native';

import type { DeviceDb } from '../../db/device-db';
import { deviceMigrations } from '../../db/migrations';
import { prepareDeviceDb } from '../../db/prepare-device-db';
import { openTestDeviceDb } from '../../db/test-support/sqljs-device-db';
import { runPull, type MirrorSource } from '../../sync/pull';
import { QuickMaterialCard } from '../QuickMaterialCard';

// jest-expo stubs expo-crypto, so a counter stands in for randomUUID.
jest.mock('expo-crypto', () => {
  let n = 0;
  return { randomUUID: () => `dddddddd-0000-4000-8000-${String((n += 1)).padStart(12, '0')}` };
});

// See SiteAttendanceScreen.test.tsx: a cold CI runner is slower than the defaults.
jest.setTimeout(30_000);
configure({ asyncUtilTimeout: 8_000 });

const USER_A = '11111111-0000-4000-8000-00000000000a';
const USER_B = '22222222-0000-4000-8000-00000000000b';
const ORG = '0a0a0a0a-0000-4000-8000-0000000000a1';
const SITE = '51000000-0000-4000-8000-000000000001';
const CEMENT = 'a1000000-0000-4000-8000-000000000001';
const SAND = 'a1000000-0000-4000-8000-000000000002';
const PULLED = new Date('2026-10-20T03:00:00.000Z');
const NOW = new Date('2026-10-20T03:40:00.000Z'); // 09:10 IST

const source = (): MirrorSource => ({
  currentUserId: async () => USER_A,
  fetchPage: async (kind, _u, after) => {
    if (after !== null) return [];
    if (kind === 'sites') {
      return [{ id: SITE, org_id: ORG, name: 'Kothrud', address: 'Pune', status: 'active', latitude: 18.5, longitude: 73.8, geofence_radius_m: 200 }];
    }
    if (kind === 'materials') {
      return [
        { material_id: CEMENT, site_id: SITE, name: 'Cement', unit: 'bag', low_stock_threshold: 10, balance: 40 },
        { material_id: SAND, site_id: SITE, name: 'Sand', unit: 'tonne', low_stock_threshold: null, balance: 3 },
      ];
    }
    return [];
  },
});

const outboxRows = (db: DeviceDb) =>
  db.all<{ payload: string }>(`select payload from outbox where entity = 'material_transactions'`);

describe('QuickMaterialCard', () => {
  let db: DeviceDb;
  beforeEach(async () => {
    db = await openTestDeviceDb();
    await prepareDeviceDb(db, deviceMigrations);
    await runPull(db, source(), { now: () => PULLED });
  });

  const show = (userId = USER_A) => render(<QuickMaterialCard db={db} userId={userId} siteId={SITE} now={() => NOW} pollMs={50} />);
  const press = async (name: string | RegExp) => fireEvent.press(await screen.findByRole('button', { name }));

  it('logs usage in three taps: Used, the quantity, Save. It is saved on the phone, dated today', async () => {
    await show();
    expect(await screen.findByText('Log Cement')).toBeTruthy();

    await press('Used');
    fireEvent.changeText(await screen.findByLabelText('Quantity of Cement'), '5');
    await press('Save');

    expect(await screen.findByText('Saved on this phone, waiting to send')).toBeTruthy();
    expect(screen.getByText(/Used 5 bag · Cement · 2026-10-20/)).toBeTruthy();
    const rows = await outboxRows(db);
    expect(rows).toHaveLength(1);
    expect(JSON.parse(rows[0]!.payload)).toEqual({ material_id: CEMENT, kind: 'usage', quantity: 5, occurred_on: '2026-10-20' });
    // Ready for the next entry: the quantity is cleared.
    expect(screen.getByLabelText('Quantity of Cement').props.value).toBe('');
  });

  it('logs a delivery with Received', async () => {
    await show();
    await press('Received');
    fireEvent.changeText(await screen.findByLabelText('Quantity of Cement'), '20');
    await press('Save');

    await screen.findByText('Saved on this phone, waiting to send');
    expect(JSON.parse((await outboxRows(db))[0]!.payload)).toMatchObject({ kind: 'receipt', quantity: 20 });
  });

  it('refuses a save with no kind chosen, and writes nothing', async () => {
    await show();
    fireEvent.changeText(await screen.findByLabelText('Quantity of Cement'), '5');
    await press('Save');

    expect(await screen.findByText('Choose what kind of entry this is.')).toBeTruthy();
    expect(await outboxRows(db)).toHaveLength(0);
  });

  it('offers the material logged last, and lets the user change it', async () => {
    await show();
    await press('Change material');
    await press('Sand');
    expect(await screen.findByText('Log Sand')).toBeTruthy();

    await press('Used');
    fireEvent.changeText(await screen.findByLabelText('Quantity of Sand'), '1');
    await press('Save');
    await screen.findByText('Saved on this phone, waiting to send');
    expect(JSON.parse((await outboxRows(db))[0]!.payload)).toMatchObject({ material_id: SAND, kind: 'usage', quantity: 1 });
  });

  it('shows nothing when the phone holds no materials for this user', async () => {
    await show(USER_B);
    // Give the first read time to finish, then check that no card appeared.
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(screen.queryByText(/^Log /)).toBeNull();
  });
});
