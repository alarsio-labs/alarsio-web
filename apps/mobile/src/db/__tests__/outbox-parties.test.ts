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

describe('device migration 20 (parties and bills)', () => {
  it('keeps every outbox row, its send order, its author and its site on a phone from version 19', async () => {
    const db = await openTestDeviceDb();
    await prepareDeviceDb(db, deviceMigrations.slice(0, 19));
    await insertOldOutboxRow(db, 'site_visits', ID_1, USER, { site_id: SITE });
    await insertOldOutboxRow(db, 'cash_entries', ID_2, USER, { site_id: SITE, b: 2 });
    await db.run(`update outbox set status = 'rejected', reason = 'permission_denied' where record_id = ?`, [ID_2]);
    const before = await db.all<Record<string, unknown>>('select * from outbox order by seq');
    expect(before.every((r) => r.site_id === null || r.site_id === SITE)).toBe(true);

    await prepareDeviceDb(db, deviceMigrations);

    expect(await db.all('select * from outbox order by seq')).toEqual(before);
    const indexes = await db.all<{ name: string }>(`select name from sqlite_master where type = 'index' and tbl_name = 'outbox'`);
    expect(indexes.map((i) => i.name)).toEqual(
      expect.arrayContaining(['outbox_status_seq', 'outbox_author_status_seq', 'outbox_author_entity_site_seq', 'outbox_author_entity_seq']),
    );
  });

  it('then accepts a party and a bill, and sends them after the older rows', async () => {
    const db = await openTestDeviceDb();
    await prepareDeviceDb(db, deviceMigrations.slice(0, 19));
    await insertOldOutboxRow(db, 'site_visits', ID_1, USER, {});
    await prepareDeviceDb(db, deviceMigrations);

    await enqueue(db, { entity: 'parties', recordId: ID_2, authorId: USER, payload: { site_id: SITE, name: 'Sharma Traders' } });
    await enqueue(db, { entity: 'party_entries', recordId: ID_3, authorId: USER, payload: { site_id: SITE, amount_paise: 100 } });

    const rows = await db.all<{ entity: string }>('select entity from outbox order by seq');
    expect(rows.map((r) => r.entity)).toEqual(['site_visits', 'parties', 'party_entries']);
    expect((await listRecords(db, USER, 'party_entries', { siteId: SITE })).map((r) => r.recordId)).toEqual([ID_3]);
  });

  it('refuses a party on a phone still on version 19', async () => {
    const db = await openTestDeviceDb();
    await prepareDeviceDb(db, deviceMigrations.slice(0, 19));

    await expect(insertOldOutboxRow(db, 'parties', ID_2, USER, {})).rejects.toThrow(/CHECK/);
  });

  it('creates the two mirrors empty', async () => {
    const db = await openTestDeviceDb();
    await prepareDeviceDb(db, deviceMigrations);

    expect(await db.all('select * from mirror_parties')).toEqual([]);
    expect(await db.all('select * from mirror_party_entries')).toEqual([]);
  });
});
