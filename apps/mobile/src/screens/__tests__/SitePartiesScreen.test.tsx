import { Stack } from 'expo-router';
import { configure, fireEvent, render, screen } from '@testing-library/react-native';

import type { DeviceDb } from '../../db/device-db';
import { deviceMigrations } from '../../db/migrations';
import { prepareDeviceDb } from '../../db/prepare-device-db';
import { openTestDeviceDb } from '../../db/test-support/sqljs-device-db';
import { addMoneyPhoto } from '../../party/money-photo';
import { saveBill, saveParty, saveRequest } from '../../party/party-store';
import type { PickResult } from '../../reports/photo-device';
import { runPull, type MirrorSource } from '../../sync/pull';
import { fakeNavigation } from '../../ui/test-support/navigation';
import { SitePartiesScreen } from '../SitePartiesScreen';

// The header title is set through expo-router, which Jest does not load.
const mockNav = fakeNavigation();
jest.mock('expo-router', () => ({ Stack: { Screen: jest.fn(() => null) }, useNavigation: () => mockNav }));

const headerTitles = () => jest.mocked(Stack.Screen).mock.calls.map((c) => (c[0] as { options: { title: string } }).options.title);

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
const SHARMA = 'd1000000-0000-4000-8000-000000000001';
const BILL = 'e1000000-0000-4000-8000-000000000001';
const PULLED = new Date('2026-12-17T03:00:00.000Z');
const NOW = new Date('2026-12-17T03:40:00.000Z'); // 09:10 IST

const source = (parties: Record<string, unknown>[] = [], bills: Record<string, unknown>[] = [], requests: Record<string, unknown>[] = []): MirrorSource => ({
  currentUserId: async () => USER_A,
  fetchPage: async (kind, _u, after) => {
    if (after !== null) return [];
    if (kind === 'sites') {
      return [{ id: SITE, org_id: ORG, name: 'Kothrud', address: 'Pune', status: 'active', latitude: 18.5, longitude: 73.8, geofence_radius_m: 200, approval_status: 'approved' }];
    }
    if (kind === 'parties') return parties;
    if (kind === 'payment_requests') return requests;
    return kind === 'party_entries' ? bills : [];
  },
});

const sharma = { id: SHARMA, org_id: ORG, name: 'Sharma Traders' };
const bill = { id: BILL, site_id: SITE, party_id: SHARMA, entry_date: '2026-12-10', kind: 'bill', amount_paise: 500000, note: null, reverses_id: null };

const asked = (over: Record<string, unknown> = {}) => ({
  id: 'f1000000-0000-4000-8000-000000000001', site_id: SITE, party_id: SHARMA, amount_paise: 100000, note: null, status: 'pending', reason: null, cash_entry_id: null,
  requested_at: '2026-12-16T08:00:00Z', ...over,
});

const outboxRows = (db: DeviceDb, entity: string) =>
  db.all<{ record_id: string; payload: string }>(`select record_id, payload from outbox where entity = ? order by seq`, [entity]);

describe('SitePartiesScreen (ADR-085)', () => {
  let db: DeviceDb;
  beforeEach(async () => {
    db = await openTestDeviceDb();
    await prepareDeviceDb(db, deviceMigrations);
  });

  const show = async (userId = USER_A, pollMs = 50) =>
    await render(<SitePartiesScreen openDb={() => Promise.resolve(db)} userId={userId} siteId={SITE} now={() => NOW} pollMs={pollMs} />);
  const pull = (parties: Record<string, unknown>[] = [], bills: Record<string, unknown>[] = [], requests: Record<string, unknown>[] = []) =>
    runPull(db, source(parties, bills, requests), { now: () => PULLED });
  const press = async (name: string | RegExp) => fireEvent.press(await screen.findByRole('button', { name }));
  /** A bill saved on this phone that the server has confirmed: the only kind this phone cancels. */
  const ownBill = async () => {
    const id = await saveBill(db, USER_A, SITE, { partyId: SHARMA, amount: '5000', note: '' }, NOW);
    await db.run(`update outbox set status = 'synced' where record_id = ?`, [id]);
    return id;
  };

  it('shows a skeleton while the phone opens', async () => {
    await render(<SitePartiesScreen openDb={() => new Promise(() => undefined)} userId={USER_A} siteId={SITE} now={() => NOW} pollMs={0} />);
    expect(screen.getByLabelText('Loading')).toBeTruthy();
  });

  it('opens on the site, titled for it, and asks for the first party when there is none', async () => {
    await pull();
    await show();

    expect(await screen.findByText('Kothrud')).toBeTruthy();
    expect(headerTitles()).toContain('Party bills · Kothrud');
    expect(screen.getByText('No parties yet. Add the first one.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add a bill' })).toBeNull();
  });

  it('shows each party with what is owed, and its bills', async () => {
    await pull([sharma], [bill]);
    await show();

    expect(await screen.findByText('Sharma Traders · owed ₹5,000')).toBeTruthy();
    expect(screen.getByText('Billed ₹5,000 · Paid ₹0')).toBeTruthy();
    expect(screen.getByText('Sharma Traders · ₹5,000 · 2026-12-10')).toBeTruthy();
    expect(screen.getByText('On the server')).toBeTruthy();
  });

  it('adds a bill for the only party in three steps with no signal: amount, then Save', async () => {
    await pull([sharma]);
    await show();
    await press('Add a bill');
    await fireEvent.changeText(await screen.findByLabelText('Amount (₹)'), '2500.50');
    await fireEvent.changeText(screen.getByLabelText('Note (optional)'), 'Sand');
    await press('Save');

    expect(await screen.findByText('Sharma Traders · ₹2,500.50 · 2026-12-17')).toBeTruthy();
    expect(screen.getByText('Sharma Traders · owed ₹2,500.50')).toBeTruthy();
    expect(screen.getByText('1 waiting to send')).toBeTruthy();
    expect(screen.getByText('Saved on this phone, waiting to send')).toBeTruthy();
    expect(screen.queryByText(/On the server/)).toBeNull();
    const rows = await outboxRows(db, 'party_entries');
    expect(rows).toHaveLength(1);
    expect(JSON.parse(rows[0]!.payload)).toEqual({
      saved_on: '2026-12-17',
      site_id: SITE,
      party_id: SHARMA,
      entry_date: '2026-12-17',
      amount_paise: 250050,
      note: 'Sand',
      reverses_id: null,
    });
  });

  it('asks the office for a payment with no signal: Ask, amount, Save', async () => {
    await pull([sharma], [bill]);
    await show();
    await press('Ask for a payment');
    expect(await screen.findByText('Ask the office to pay Sharma Traders')).toBeTruthy();
    expect(screen.getByText('The office decides. Owed now: ₹5,000.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Amount (₹)'), '1000');
    await fireEvent.changeText(screen.getByLabelText('Note (optional)'), 'For sand');
    await press('Save');

    expect(await screen.findByText('Payment requests')).toBeTruthy();
    expect(screen.getByText('Sharma Traders · ₹1,000')).toBeTruthy();
    expect(screen.getByText('Saved on this phone, waiting to send')).toBeTruthy();
    expect(screen.getByText('1 waiting to send')).toBeTruthy();
    const rows = await outboxRows(db, 'payment_requests');
    expect(rows).toHaveLength(1);
    expect(JSON.parse(rows[0]!.payload)).toEqual({ site_id: SITE, party_id: SHARMA, amount_paise: 100000, note: 'For sand' });
    // Nothing was written to the books: the office decides.
    expect(await outboxRows(db, 'party_entries')).toEqual([]);
  });

  it('says so, and writes nothing, when the request is more than is owed', async () => {
    await pull([sharma], [bill]);
    await show();
    await press('Ask for a payment');
    await fireEvent.changeText(await screen.findByLabelText('Amount (₹)'), '5000.01');
    await press('Save');

    expect(await screen.findByText('That is more than is owed to this party.')).toBeTruthy();
    expect(await outboxRows(db, 'payment_requests')).toEqual([]);
  });

  it('offers no request button when nothing is owed to the party', async () => {
    await pull([sharma]);
    await show();

    expect(await screen.findByText('Sharma Traders · owed ₹0')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ask for a payment' })).toBeNull();
  });

  it.each([
    ['pending', null, 'Waiting for the office'],
    ['paid', null, 'Paid'],
    ['declined', 'Not agreed', 'Declined: Not agreed'],
    ['undone', null, 'Payment undone'],
  ])('shows the office answer to a request the server holds: %s', async (status, reason, text) => {
    await pull([sharma], [bill], [asked({ status, reason })]);
    await show();

    expect(await screen.findByText('Sharma Traders · ₹1,000')).toBeTruthy();
    expect(screen.getByText(text)).toBeTruthy();
  });

  it('adds a new party, then goes straight to its first bill', async () => {
    await pull();
    await show();
    await press('Add a party');
    await fireEvent.changeText(await screen.findByLabelText('Party name'), 'Gupta Cement');
    await press('Save');

    expect(await screen.findByLabelText('Amount (₹)')).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Gupta Cement' })).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Amount (₹)'), '100');
    await press('Save');
    await screen.findByText('Gupta Cement · ₹100 · 2026-12-17');
    const parties = await outboxRows(db, 'parties');
    expect(parties.map((p) => JSON.parse(p.payload))).toEqual([{ site_id: SITE, name: 'Gupta Cement' }]);
    expect(JSON.parse((await outboxRows(db, 'party_entries'))[0]!.payload)).toMatchObject({ party_id: parties[0]!.record_id });
  });

  it('refuses a duplicate name and a missing party or amount in plain words, writing nothing', async () => {
    await pull([sharma, { id: 'd1000000-0000-4000-8000-000000000002', org_id: ORG, name: 'Gupta Cement' }]);
    await show();
    await press('Add a party');
    await fireEvent.changeText(await screen.findByLabelText('Party name'), 'SHARMA traders');
    await press('Save');
    expect(await screen.findByText('A party with this name already exists.')).toBeTruthy();
    await press('Cancel');

    await press('Add a bill');
    await fireEvent.changeText(await screen.findByLabelText('Amount (₹)'), '100');
    await press('Save');
    expect(await screen.findByText('Choose a party.')).toBeTruthy();
    await press('Gupta Cement');
    await fireEvent.changeText(screen.getByLabelText('Amount (₹)'), '');
    await press('Save');
    expect(await screen.findByText('Enter the amount.')).toBeTruthy();
    expect(await outboxRows(db, 'parties')).toEqual([]);
    expect(await outboxRows(db, 'party_entries')).toEqual([]);
  });

  it('cancels a bill the server holds after a second tap, and shows the account netted out', async () => {
    await pull([sharma]);
    const id = await ownBill();
    await show();
    await press('Cancel this bill');
    expect(screen.getByText('Cancel the bill of ₹5,000? This cannot be undone.')).toBeTruthy();
    await press('Yes, cancel it');

    expect(await screen.findByText('Sharma Traders · owed ₹0')).toBeTruthy();
    expect(screen.getByText('Cancelled')).toBeTruthy();
    const rows = await outboxRows(db, 'party_entries');
    expect(JSON.parse(rows[1]!.payload)).toMatchObject({ reverses_id: id, amount_paise: 500000 });
  });

  it('keeps a bill when Keep it is chosen', async () => {
    await pull([sharma]);
    await ownBill();
    await show();
    await press('Cancel this bill');
    await press('Keep it');

    expect(await screen.findByRole('button', { name: 'Cancel this bill' })).toBeTruthy();
    expect(await outboxRows(db, 'party_entries')).toHaveLength(1);
  });

  it('offers no Cancel on a bill the server holds that was not saved on this phone', async () => {
    await pull([sharma], [bill]);
    await show();

    expect(await screen.findByText('Sharma Traders · ₹5,000 · 2026-12-10')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cancel this bill' })).toBeNull();
  });

  it('shows a party the server refused with the reason, counts one waiting to send, and keeps the refused one out of the bill choices', async () => {
    await pull([sharma]);
    const refusedId = await saveParty(db, USER_A, SITE, 'Gupta Cement', NOW);
    await db.run(`update outbox set status = 'conflict', reason = 'duplicate' where record_id = ?`, [refusedId]);
    await saveParty(db, USER_A, SITE, 'Patel Hardware', NOW);
    await show();

    expect(await screen.findByText('Gupta Cement · owed ₹0')).toBeTruthy();
    expect(screen.getAllByText(/Needs attention/)).toHaveLength(1);
    expect(screen.getByText('Patel Hardware · owed ₹0')).toBeTruthy();
    expect(screen.getByText('Saved on this phone, waiting to send')).toBeTruthy();
    expect(screen.getByText('1 waiting to send')).toBeTruthy();
    await press('Add a bill');
    expect(await screen.findByRole('button', { name: 'Patel Hardware' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Gupta Cement' })).toBeNull();
  });

  it('says why a bill for a refused party cannot be sent', async () => {
    await pull();
    const partyId = await saveParty(db, USER_A, SITE, 'Gupta Cement', NOW);
    await saveBill(db, USER_A, SITE, { partyId, amount: '100', note: '' }, NOW);
    await db.run(`update outbox set status = 'conflict', reason = 'duplicate' where record_id = ?`, [partyId]);
    await show();

    expect(await screen.findByText(/cannot be sent because its party was not accepted/)).toBeTruthy();
  });

  it('marks the chosen party as selected for a screen reader, not by colour alone', async () => {
    await pull([sharma, { id: 'd1000000-0000-4000-8000-000000000002', org_id: ORG, name: 'Gupta Cement' }]);
    await show();
    await press('Add a bill');
    await press('Gupta Cement');

    expect(screen.getByRole('button', { name: 'Gupta Cement' })).toBeSelected();
    expect(screen.getByRole('button', { name: 'Sharma Traders' })).not.toBeSelected();
  });

  it('asks before Back throws away typed text, and not once the bill is saved', async () => {
    await pull([sharma]);
    await show();
    await press('Add a bill');
    await fireEvent.changeText(await screen.findByLabelText('Amount (₹)'), '100');
    expect(mockNav.back()).toBe(true);
    await press('Stay and keep typing');

    await press('Save');
    await screen.findByText('Saved on this phone, waiting to send');
    expect(mockNav.back()).toBe(false);
  });

  it('says the site is not here when the phone does not hold it', async () => {
    await show(USER_B);
    expect(await screen.findByText('This site is not on this phone.')).toBeTruthy();
  });

  describe('photos (ADR-088)', () => {
    const files = {
      keep: jest.fn(async (_uri: string, id: string) => ({ uri: `money-photos/${id}.jpg`, sizeBytes: 1000 })),
      read: jest.fn(),
      remove: jest.fn(async () => undefined),
    };
    const pick = jest.fn<Promise<PickResult>, ['camera' | 'library']>(async () => ({ kind: 'picked', uri: 'file:///cache/p.jpg' }));
    const showWithPhotos = async () =>
      await render(
        <SitePartiesScreen openDb={() => Promise.resolve(db)} userId={USER_A} siteId={SITE} now={() => NOW} pollMs={50} photos={{ files, pick }} />,
      );

    it('adds a photo to a bill of this phone, sent after the bill', async () => {
      await pull([sharma]);
      const billId = await ownBill();
      await showWithPhotos();

      await press('Add a photo');
      await press('Take photo');
      expect(await screen.findByText(/Photo 1/)).toBeTruthy();

      const [row] = await outboxRows(db, 'money_photos');
      expect(JSON.parse(row!.payload)).toEqual({
        site_id: SITE, bill_id: billId, request_id: null, storage_path: `${ORG}/${SITE}/${billId}/${row!.record_id}.jpg`,
        size_bytes: 1000, content_type: 'image/jpeg',
      });
      expect(pick).toHaveBeenCalledWith('camera');
    });

    it('adds a photo to a payment request, and stops at three', async () => {
      await pull([sharma], [bill]);
      const requestId = await saveRequest(db, USER_A, SITE, { partyId: SHARMA, amount: '1000', note: '' }, NOW);
      await showWithPhotos();

      for (let n = 1; n <= 3; n += 1) {
        await press('Add a photo');
        await press('Choose photo');
        expect(await screen.findByText(new RegExp(`Photo ${n}`))).toBeTruthy();
      }

      expect(screen.queryByRole('button', { name: 'Add a photo' })).toBeNull();
      const rows = await outboxRows(db, 'money_photos');
      expect(rows.map((r) => JSON.parse(r.payload).request_id)).toEqual([requestId, requestId, requestId]);
      await expect(addMoneyPhoto(db, USER_A, SITE, 'request', requestId, 'file:///p.jpg', files)).rejects.toThrow('too_many');
    });

    it('offers no photo on a bill from the server, and takes none for another user', async () => {
      await pull([sharma], [bill]);
      await showWithPhotos();

      await screen.findByText(/Sharma Traders · ₹5,000/);
      expect(screen.queryByRole('button', { name: 'Add a photo' })).toBeNull();
      const own = await saveBill(db, USER_A, SITE, { partyId: SHARMA, amount: '10', note: '' }, NOW);
      await expect(addMoneyPhoto(db, USER_B, SITE, 'bill', own, 'file:///p.jpg', files)).rejects.toThrow('not_found');
    });

    it('says why nothing was added when access is denied', async () => {
      await pull([sharma]);
      await ownBill();
      pick.mockResolvedValueOnce({ kind: 'denied' });
      await showWithPhotos();

      await press('Add a photo');
      await press('Take photo');

      expect(await screen.findByText("Allow access in your phone's settings to add a photo.")).toBeTruthy();
      expect(await outboxRows(db, 'money_photos')).toHaveLength(0);
    });
  });
});
