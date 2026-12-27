import { configure, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import type { DeviceDb } from '../../db/device-db';
import { deviceMigrations } from '../../db/migrations';
import { prepareDeviceDb } from '../../db/prepare-device-db';
import { openTestDeviceDb } from '../../db/test-support/sqljs-device-db';
import { runPull, type MirrorSource } from '../../sync/pull';
import { saveAdvance } from '../../advances/advance-store';
import { reverseEntry, saveEntry } from '../../cash/cash-store';
import { QuickCashCard } from '../QuickCashCard';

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
const KOTHRUD = '51000000-0000-4000-8000-000000000001';
const BANER = '51000000-0000-4000-8000-000000000002';
const RAM = '77000000-0000-4000-8000-000000000001';
const SITA = '77000000-0000-4000-8000-000000000002';
const PULLED = new Date('2026-10-20T03:00:00.000Z');
const NOW = new Date('2026-10-20T03:40:00.000Z'); // 09:10 IST
const SITES = [
  { id: KOTHRUD, name: 'Kothrud' },
  { id: BANER, name: 'Baner' },
];

const rostered = (n: number, workerId: string, name: string, siteId: string) => ({
  assignment_id: `a5000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  worker_id: workerId,
  site_id: siteId,
  worker_code: `W-${n}`,
  name,
  trade: 'mason',
  assigned_at: '2026-10-01T04:00:00+00:00',
  unassigned_at: null,
});

const site = (id: string, name: string) => ({ id, org_id: ORG, name, address: 'Pune', status: 'active', latitude: 18.5, longitude: 73.8, geofence_radius_m: 200, approval_status: 'approved' });

const source = (): MirrorSource => ({
  currentUserId: async () => USER_A,
  fetchPage: async (kind, _u, after) => {
    if (after !== null) return [];
    if (kind === 'sites') return [site(KOTHRUD, 'Kothrud'), site(BANER, 'Baner')];
    if (kind === 'roster') return [rostered(1, RAM, 'Ram', KOTHRUD), rostered(2, SITA, 'Sita', KOTHRUD), rostered(3, SITA, 'Sita', BANER)];
    return [];
  },
});

const rows = (db: DeviceDb, entity: 'cash_entries' | 'worker_advances') =>
  db.all<{ payload: string }>(`select payload from outbox where entity = '${entity}' order by seq`);

describe('QuickCashCard', () => {
  let db: DeviceDb;
  beforeEach(async () => {
    db = await openTestDeviceDb();
    await prepareDeviceDb(db, deviceMigrations);
    await runPull(db, source(), { now: () => PULLED });
  });

  const show = (userId = USER_A, sites = SITES) =>
    render(<QuickCashCard db={db} userId={userId} sites={sites} now={() => NOW} pollMs={50} />);
  const press = async (name: string | RegExp) => fireEvent.press(await screen.findByRole('button', { name }));

  it('logs cash spent in two taps: the amount, Save. It is saved on the phone, dated today', async () => {
    await show();
    expect(await screen.findByText('Cash · Kothrud')).toBeTruthy();

    fireEvent.changeText(await screen.findByLabelText('Amount (₹)'), '450');
    await press('Save');

    expect(await screen.findByText('Saved on this phone, waiting to send')).toBeTruthy();
    expect(screen.getByText(/Wages · ₹450 · 2026-10-20/)).toBeTruthy();
    const saved = await rows(db, 'cash_entries');
    expect(saved).toHaveLength(1);
    expect(JSON.parse(saved[0]!.payload)).toMatchObject({ site_id: KOTHRUD, category: 'wages', amount_paise: 45000, entry_date: '2026-10-20' });
    expect(screen.getByLabelText('Amount (₹)').props.value).toBe('');
  });

  it('offers the type used last at the site, and lets the user change it', async () => {
    await show();
    await press('Change type');
    await press('Food');
    fireEvent.changeText(await screen.findByLabelText('Amount (₹)'), '120');
    await press('Save');
    await screen.findByText('Saved on this phone, waiting to send');
    expect(JSON.parse((await rows(db, 'cash_entries'))[0]!.payload)).toMatchObject({ category: 'food', amount_paise: 12000 });
    expect(await screen.findByText('Type: Food')).toBeTruthy();
  });

  it('pays an advance in three taps: Advance, the amount, Save', async () => {
    await show();
    await press('Advance');
    expect(await screen.findByText('Worker: Ram')).toBeTruthy();
    fireEvent.changeText(await screen.findByLabelText('Amount (₹)'), '500');
    await press('Save');

    expect(await screen.findByText('Saved on this phone, waiting to send')).toBeTruthy();
    const saved = await rows(db, 'worker_advances');
    expect(saved).toHaveLength(1);
    expect(JSON.parse(saved[0]!.payload)).toMatchObject({ site_id: KOTHRUD, worker_id: RAM, amount_paise: 50000, paid_on: '2026-10-20' });
  });

  it('offers the worker paid last, and lets the user change the worker', async () => {
    await show();
    await press('Advance');
    await press('Change worker');
    await press('Sita');
    fireEvent.changeText(await screen.findByLabelText('Amount (₹)'), '200');
    await press('Save');
    await screen.findByText('Saved on this phone, waiting to send');
    expect(JSON.parse((await rows(db, 'worker_advances'))[0]!.payload)).toMatchObject({ worker_id: SITA });
  });

  it('opens on the worker paid last', async () => {
    await saveAdvance(db, USER_A, KOTHRUD, { workerId: SITA, amount: '200', note: '' }, NOW);
    await show();
    await press('Advance');
    expect(await screen.findByText('Worker: Sita')).toBeTruthy();
  });

  it('opens on the site of the last entry, and Change site switches it', async () => {
    await saveEntry(db, USER_A, BANER, { category: 'food', amount: '90', note: '' }, NOW);
    await show();
    expect(await screen.findByText('Cash · Baner')).toBeTruthy();
    expect(await screen.findByText('Type: Food')).toBeTruthy();

    await press('Change site');
    await press('Kothrud');
    expect(await screen.findByText('Cash · Kothrud')).toBeTruthy();
    fireEvent.changeText(await screen.findByLabelText('Amount (₹)'), '60');
    await press('Save');
    await screen.findByText('Saved on this phone, waiting to send');
    expect(JSON.parse((await rows(db, 'cash_entries'))[1]!.payload)).toMatchObject({ site_id: KOTHRUD });
  });

  it('refuses an empty or zero amount and writes nothing', async () => {
    await show();
    await press('Save');
    expect(await screen.findByText('Enter the amount.')).toBeTruthy();
    fireEvent.changeText(screen.getByLabelText('Amount (₹)'), '0');
    await press('Save');
    expect(await screen.findByText('The amount must be more than zero.')).toBeTruthy();
    expect(await rows(db, 'cash_entries')).toHaveLength(0);
  });

  describe('Same as last', () => {
    const amountField = () => screen.getByLabelText('Amount (₹)');
    const chip = (text: string) => screen.findByRole('button', { name: text });
    const amountIs = (value: string) => waitFor(() => expect(amountField().props.value).toBe(value));

    it('fills the amount of the last entry of this type in one tap, and Save is still the user\'s', async () => {
      await saveEntry(db, USER_A, KOTHRUD, { category: 'wages', amount: '450', note: '' }, NOW);
      await show();
      fireEvent.press(await chip('Same as last: ₹450'));
      await amountIs('450');
      expect(await rows(db, 'cash_entries')).toHaveLength(1);

      await press('Save');
      await waitFor(async () => expect(await rows(db, 'cash_entries')).toHaveLength(2));
      expect(JSON.parse((await rows(db, 'cash_entries'))[1]!.payload)).toMatchObject({ category: 'wages', amount_paise: 45000 });
    });

    it('hides once something is typed, and follows the type shown', async () => {
      await saveEntry(db, USER_A, KOTHRUD, { category: 'wages', amount: '450', note: '' }, NOW);
      await saveEntry(db, USER_A, KOTHRUD, { category: 'food', amount: '120', note: '' }, NOW);
      await show();
      await chip('Same as last: ₹120');
      await press('Change type');
      await press('Wages');
      await chip('Same as last: ₹450');
      fireEvent.changeText(amountField(), '5');
      await waitFor(() => expect(screen.queryByRole('button', { name: /Same as last/ })).toBeNull());
    });

    it('offers nothing for a type with no earlier entry', async () => {
      await saveEntry(db, USER_A, KOTHRUD, { category: 'wages', amount: '450', note: '' }, NOW);
      await show();
      await chip('Same as last: ₹450');
      await press('Change type');
      await press('Food');
      await waitFor(() => expect(screen.queryByRole('button', { name: /Same as last/ })).toBeNull());
    });

    it('keeps paise and drops the rupee sign and commas', async () => {
      await saveEntry(db, USER_A, KOTHRUD, { category: 'wages', amount: '120000', note: '' }, NOW);
      await show();
      fireEvent.press(await chip('Same as last: ₹1,20,000'));
      await amountIs('120000');
      fireEvent.changeText(amountField(), '');
      await saveEntry(db, USER_A, KOTHRUD, { category: 'wages', amount: '120.5', note: '' }, new Date(NOW.getTime() + 60_000));
      fireEvent.press(await chip('Same as last: ₹120.50'));
      await amountIs('120.50');
    });

    it('offers the amount last paid to the worker shown, and follows a change of worker', async () => {
      await saveAdvance(db, USER_A, KOTHRUD, { workerId: RAM, amount: '500', note: '' }, NOW);
      await saveAdvance(db, USER_A, KOTHRUD, { workerId: SITA, amount: '200', note: '' }, NOW);
      await show();
      await press('Advance');
      await chip('Same as last: ₹200');
      await press('Change worker');
      await press('Ram');
      fireEvent.press(await chip('Same as last: ₹500'));
      await amountIs('500');
    });

    it('offers nothing for a worker who was never paid', async () => {
      await saveAdvance(db, USER_A, KOTHRUD, { workerId: SITA, amount: '200', note: '' }, NOW);
      await show();
      await press('Advance');
      await chip('Same as last: ₹200');
      await press('Change worker');
      await press('Ram');
      await waitFor(() => expect(screen.queryByRole('button', { name: /Same as last/ })).toBeNull());
    });

    it('never offers a cancelled entry: the earlier one is offered instead', async () => {
      await saveEntry(db, USER_A, KOTHRUD, { category: 'wages', amount: '450', note: '' }, NOW);
      const wrong = await saveEntry(db, USER_A, KOTHRUD, { category: 'wages', amount: '4500', note: '' }, new Date(NOW.getTime() + 60_000));
      await db.run(`update outbox set status = 'synced'`);
      await reverseEntry(db, USER_A, KOTHRUD, wrong, NOW);
      await show();
      await chip('Same as last: ₹450');
      expect(screen.queryByRole('button', { name: 'Same as last: ₹4,500' })).toBeNull();
    });
  });

  it('shows nothing when the phone holds no sites for this user', async () => {
    await show(USER_B, []);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(screen.queryByText(/^Cash · /)).toBeNull();
  });
});
