import { enqueue, listRecords } from '../../sync/outbox';
import { deviceMigrations } from '../migrations';
import { prepareDeviceDb } from '../prepare-device-db';
import { insertOldOutboxRow } from '../test-support/old-outbox';
import { openTestDeviceDb } from '../test-support/sqljs-device-db';

const USER = '11111111-0000-4000-8000-00000000000a';
const SITE = '51000000-0000-4000-8000-000000000001';
const ID_1 = '22222222-0000-4000-8000-000000000001';
const ID_2 = '22222222-0000-4000-8000-000000000002';
const ID_3 = '22222222-0000-4000-8000-000000000003';

describe('device migration 23 (payment requests)', () => {
  it('keeps every outbox row, its send order, its author and its site on a phone from version 22', async () => {
    const db = await openTestDeviceDb();
    await prepareDeviceDb(db, deviceMigrations.slice(0, 22));
    await insertOldOutboxRow(db, 'party_entries', ID_1, USER, { site_id: SITE });
    await insertOldOutboxRow(db, 'parties', ID_2, USER, { site_id: SITE, name: 'Sharma Traders' });
    await db.run(`update outbox set status = 'rejected', reason = 'permission_denied' where record_id = ?`, [ID_2]);
    const before = await db.all<Record<string, unknown>>('select * from outbox order by seq');

    await prepareDeviceDb(db, deviceMigrations);

    expect(await db.all('select * from outbox order by seq')).toEqual(before);
    const indexes = await db.all<{ name: string }>(`select name from sqlite_master where type = 'index' and tbl_name = 'outbox'`);
    expect(indexes.map((i) => i.name)).toEqual(
      expect.arrayContaining(['outbox_status_seq', 'outbox_author_status_seq', 'outbox_author_entity_site_seq', 'outbox_author_entity_seq']),
    );
  });

  it('then accepts a payment request, and lists it by site', async () => {
    const db = await openTestDeviceDb();
    await prepareDeviceDb(db, deviceMigrations.slice(0, 22));
    await insertOldOutboxRow(db, 'party_entries', ID_1, USER, {});
    await prepareDeviceDb(db, deviceMigrations);

    await enqueue(db, { entity: 'payment_requests', recordId: ID_3, authorId: USER, payload: { site_id: SITE, amount_paise: 100 } });

    const rows = await db.all<{ entity: string }>('select entity from outbox order by seq');
    expect(rows.map((r) => r.entity)).toEqual(['party_entries', 'payment_requests']);
    expect((await listRecords(db, USER, 'payment_requests', { siteId: SITE })).map((r) => r.recordId)).toEqual([ID_3]);
  });

  it('refuses a payment request on a phone still on version 22', async () => {
    const db = await openTestDeviceDb();
    await prepareDeviceDb(db, deviceMigrations.slice(0, 22));

    await expect(insertOldOutboxRow(db, 'payment_requests', ID_3, USER, {})).rejects.toThrow(/CHECK/);
  });

  it('creates the mirror empty, and refuses a decision the office cannot make', async () => {
    const db = await openTestDeviceDb();
    await prepareDeviceDb(db, deviceMigrations);

    expect(await db.all('select * from mirror_payment_requests')).toEqual([]);
    await expect(
      db.run(
        `insert into mirror_payment_requests (id, site_id, party_id, amount_paise, status, requested_at) values (?, ?, ?, 1, 'approved', 'x')`,
        [ID_1, SITE, ID_2],
      ),
    ).rejects.toThrow(/CHECK/);
  });
});
