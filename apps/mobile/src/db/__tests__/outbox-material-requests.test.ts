import { enqueue, listRecords } from '../../sync/outbox';
import { deviceMigrations } from '../migrations';
import { prepareDeviceDb } from '../prepare-device-db';
import { insertOldOutboxRow } from '../test-support/old-outbox';
import { openTestDeviceDb } from '../test-support/sqljs-device-db';

const USER = '11111111-0000-4000-8000-00000000000a';
const ID_1 = '22222222-0000-4000-8000-000000000001';
const ID_2 = '22222222-0000-4000-8000-000000000002';
const ID_3 = '22222222-0000-4000-8000-000000000003';

describe('device migration 16 (material requests)', () => {
  it('keeps every outbox row, its send order and its author on a phone from version 15', async () => {
    const db = await openTestDeviceDb();
    await prepareDeviceDb(db, deviceMigrations.slice(0, 15));
    await insertOldOutboxRow(db, 'site_visits', ID_1, USER, { a: 1 });
    await insertOldOutboxRow(db, 'cash_entries', ID_2, USER, { b: 2 });
    await db.run(`update outbox set status = 'rejected', reason = 'permission_denied' where record_id = ?`, [ID_2]);
    const before = await db.all<Record<string, unknown>>('select * from outbox order by seq');

    await prepareDeviceDb(db, deviceMigrations);

    // Migration 18 adds site_id; these payloads name no site, so it stays null.
    expect(await db.all('select * from outbox order by seq')).toEqual(before.map((r) => ({ ...r, site_id: null })));
    const indexes = await db.all<{ name: string }>(`select name from sqlite_master where type = 'index' and tbl_name = 'outbox'`);
    expect(indexes.map((i) => i.name)).toEqual(expect.arrayContaining(['outbox_status_seq', 'outbox_author_status_seq']));
  });

  it('then accepts a material request, and sends it after the older rows', async () => {
    const db = await openTestDeviceDb();
    await prepareDeviceDb(db, deviceMigrations.slice(0, 15));
    await insertOldOutboxRow(db, 'site_visits', ID_1, USER, {});
    await prepareDeviceDb(db, deviceMigrations);

    await enqueue(db, { entity: 'material_requests', recordId: ID_3, authorId: USER, payload: { quantity: 5 } });

    const rows = await db.all<{ entity: string }>('select entity from outbox order by seq');
    expect(rows.map((r) => r.entity)).toEqual(['site_visits', 'material_requests']);
    expect((await listRecords(db, USER, 'material_requests')).map((r) => r.recordId)).toEqual([ID_3]);
  });

  it('refuses a material request on a phone still on version 15', async () => {
    const db = await openTestDeviceDb();
    await prepareDeviceDb(db, deviceMigrations.slice(0, 15));

    await expect(insertOldOutboxRow(db, 'material_requests', ID_3, USER, {})).rejects.toThrow(/CHECK/);
  });
});
