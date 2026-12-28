import { deviceMigrations } from '../../db/migrations';
import { prepareDeviceDb } from '../../db/prepare-device-db';
import { openTestDeviceDb } from '../../db/test-support/sqljs-device-db';
import { listRecords } from '../../sync/outbox';
import { saveEntry } from '../cash-store';

jest.mock('expo-crypto', () => ({ randomUUID: () => 'eeeeeeee-0000-4000-8000-000000000001' }));

const USER = '11111111-0000-4000-8000-00000000000a';
const SITE = '51000000-0000-4000-8000-000000000001';

it('saves an expense on the phone with no signal, ready to send', async () => {
  const db = await openTestDeviceDb();
  await prepareDeviceDb(db, deviceMigrations);
  await saveEntry(db, USER, SITE, { category: 'other', amount: '', note: '', head: 'tea', quantity: '20', rate: '10' }, new Date('2026-12-28T09:00:00.000Z'));
  const [row] = await listRecords(db, USER, 'cash_entries', { siteId: SITE });
  expect(row?.status).toBe('pending');
  expect(row?.payload).toMatchObject({ category: 'other', head: 'tea', quantity: 20, rate_paise: 1000, amount_paise: 20000 });
});
