import { deviceMigrations } from '../migrations';
import { prepareDeviceDb } from '../prepare-device-db';
import { openTestDeviceDb } from '../test-support/sqljs-device-db';

const ID_1 = '22222222-0000-4000-8000-000000000001';
const ID_2 = '22222222-0000-4000-8000-000000000002';
const SITE = '51000000-0000-4000-8000-000000000001';

const insertOldRow = (db: Awaited<ReturnType<typeof openTestDeviceDb>>, id: string) =>
  db.run(
    `insert into mirror_cash_entries (id, site_id, entry_date, category, amount_paise) values (?, ?, '2026-11-10', 'wages', 500)`,
    [id, SITE],
  );

describe('device migration 19 (cash entry source)', () => {
  it('turns every row already in the mirror into a site entry', async () => {
    const db = await openTestDeviceDb();
    await prepareDeviceDb(db, deviceMigrations.slice(0, 18));
    await insertOldRow(db, ID_1);
    await insertOldRow(db, ID_2);

    await prepareDeviceDb(db, deviceMigrations);

    expect(await db.all('select id, source, amount_paise from mirror_cash_entries order by id')).toEqual([
      { id: ID_1, source: 'site', amount_paise: 500 },
      { id: ID_2, source: 'site', amount_paise: 500 },
    ]);
  });

  it('refuses a source other than site or office', async () => {
    const db = await openTestDeviceDb();
    await prepareDeviceDb(db, deviceMigrations);

    await expect(
      db.run(
        `insert into mirror_cash_entries (id, site_id, entry_date, category, amount_paise, source) values (?, ?, '2026-11-10', 'wages', 500, 'bank')`,
        [ID_1, SITE],
      ),
    ).rejects.toThrow(/CHECK/);
  });
});
