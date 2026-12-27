import { act, configure, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import type { DeviceDb } from '../../db/device-db';
import { deviceMigrations } from '../../db/migrations';
import { prepareDeviceDb } from '../../db/prepare-device-db';
import { openTestDeviceDb } from '../../db/test-support/sqljs-device-db';
import i18n from '../../i18n';
import { saveMovement } from '../../materials/movement-store';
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
const SITE_2 = '51000000-0000-4000-8000-000000000002';
const SAND = 'a1000000-0000-4000-8000-000000000002';
const BRICKS = 'a1000000-0000-4000-8000-000000000003';
const ONE_SITE = [{ id: SITE, name: 'Kothrud' }];
const TWO_SITES = [...ONE_SITE, { id: SITE_2, name: 'Baner' }];
const PULLED = new Date('2026-10-20T03:00:00.000Z');
const NOW = new Date('2026-10-20T03:40:00.000Z'); // 09:10 IST

const source = (): MirrorSource => ({
  currentUserId: async () => USER_A,
  fetchPage: async (kind, _u, after) => {
    if (after !== null) return [];
    if (kind === 'sites') {
      return [
        { id: SITE, org_id: ORG, name: 'Kothrud', address: 'Pune', status: 'active', latitude: 18.5, longitude: 73.8, geofence_radius_m: 200, approval_status: 'approved' },
        { id: SITE_2, org_id: ORG, name: 'Baner', address: 'Pune', status: 'active', latitude: 18.6, longitude: 73.7, geofence_radius_m: 200, approval_status: 'approved' },
      ];
    }
    if (kind === 'materials') {
      return [
        { material_id: CEMENT, site_id: SITE, name: 'Cement', unit: 'bag', low_stock_threshold: 10, balance: 40 },
        { material_id: SAND, site_id: SITE, name: 'Sand', unit: 'tonne', low_stock_threshold: null, balance: 3 },
        { material_id: BRICKS, site_id: SITE_2, name: 'Bricks', unit: 'piece', low_stock_threshold: null, balance: 900 },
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

  const show = (userId = USER_A, sites = ONE_SITE) =>
    render(<QuickMaterialCard db={db} userId={userId} sites={sites} now={() => NOW} pollMs={50} />);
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
    expect(JSON.parse(rows[0]!.payload)).toEqual({ material_id: CEMENT, kind: 'usage', quantity: 5, occurred_on: '2026-10-20', saved_on: '2026-10-20' });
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

  describe('site', () => {
    it('shows no Change site button for a one-site user', async () => {
      await show();
      await screen.findByText('Log Cement');
      expect(screen.queryByRole('button', { name: 'Change site' })).toBeNull();
    });

    it('opens on the first site when nothing is logged, then on the site used last', async () => {
      const first = await show(USER_A, TWO_SITES);
      expect(await screen.findByText('Log Cement · Kothrud')).toBeTruthy();
      await first.unmount();

      await saveMovement(db, USER_A, { materialId: BRICKS, kind: 'usage', quantity: '100', reason: '' }, NOW);
      await show(USER_A, TWO_SITES);
      expect(await screen.findByText('Log Bricks · Baner')).toBeTruthy();
    });

    it('lets the user change the site, and logs the material of that site', async () => {
      await show(USER_A, TWO_SITES);
      await press('Change site');
      await press('Baner');
      expect(await screen.findByText('Log Bricks · Baner')).toBeTruthy();

      await press('Used');
      fireEvent.changeText(await screen.findByLabelText('Quantity of Bricks'), '50');
      await press('Save');
      await screen.findByText('Saved on this phone, waiting to send');
      expect(JSON.parse((await outboxRows(db))[0]!.payload)).toMatchObject({ material_id: BRICKS, quantity: 50 });
    });
  });

  describe('same as last', () => {
    const logged = (kind: 'usage' | 'receipt', quantity: string, materialId = CEMENT) =>
      saveMovement(db, USER_A, { materialId, kind, quantity, reason: '' }, NOW);

    it('fills the quantity with one tap, then Save writes it', async () => {
      await logged('usage', '10');
      await show();
      await press('Used');
      await press('Same as last: 10 bag');

      expect((await screen.findByLabelText('Quantity of Cement')).props.value).toBe('10');
      await press('Save');
      await waitFor(async () => expect(await outboxRows(db)).toHaveLength(2));
      expect(JSON.parse((await outboxRows(db))[0]!.payload)).toMatchObject({ kind: 'usage', quantity: 10 });
    });

    it('offers nothing until a kind is chosen, and only the last quantity of that kind', async () => {
      await logged('usage', '10');
      await logged('receipt', '40');
      await show();
      await screen.findByText('Log Cement');
      expect(screen.queryByRole('button', { name: /Same as last/ })).toBeNull();

      await press('Received');
      expect(await screen.findByRole('button', { name: 'Same as last: 40 bag' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Same as last: 10 bag' })).toBeNull();
    });

    it('offers nothing for a material with no earlier entry of that kind', async () => {
      await logged('usage', '10');
      await show();
      await press('Change material');
      await press('Sand');
      await press('Used');
      await screen.findByLabelText('Quantity of Sand');
      expect(screen.queryByRole('button', { name: /Same as last/ })).toBeNull();
    });

    it('fills a large quantity without a thousands comma', async () => {
      await logged('receipt', '1200');
      await show();
      await press('Received');
      await press('Same as last: 1,200 bag');
      expect((await screen.findByLabelText('Quantity of Cement')).props.value).toBe('1200');
    });

    it('goes away once a quantity is typed', async () => {
      await logged('usage', '10');
      await show();
      await press('Used');
      await screen.findByRole('button', { name: 'Same as last: 10 bag' });
      fireEvent.changeText(screen.getByLabelText('Quantity of Cement'), '4');
      await waitFor(() => expect(screen.queryByRole('button', { name: /Same as last/ })).toBeNull());
    });

    it('says the new buttons in Hindi', async () => {
      await logged('usage', '10');
      await act(async () => {
        await i18n.changeLanguage('hi');
      });
      try {
        await show(USER_A, TWO_SITES);
        expect(await screen.findByRole('button', { name: 'साइट बदलें' })).toBeTruthy();
        await press(i18n.t('siteMaterials.kind.usage'));
        expect(await screen.findByRole('button', { name: 'पिछली बार जितना: 10 bag' })).toBeTruthy();
      } finally {
        await act(async () => {
          await i18n.changeLanguage('en');
        });
      }
    });
  });

  it('shows nothing when the phone holds no materials for this user', async () => {
    await show(USER_B);
    // Give the first read time to finish, then check that no card appeared.
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(screen.queryByText(/^Log /)).toBeNull();
  });
});
