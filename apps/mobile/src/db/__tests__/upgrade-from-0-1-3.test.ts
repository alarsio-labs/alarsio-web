import { listRecords, enqueue } from '../../sync/outbox';
import { readSites } from '../../sync/pull';
import { deviceMigrations } from '../migrations';
import { prepareDeviceDb } from '../prepare-device-db';
import { readUserVersion } from '../run-migrations';
import { openTestDeviceDb } from '../test-support/sqljs-device-db';

const USER = '11111111-0000-4000-8000-00000000000a';
const SITE = '51000000-0000-4000-8000-000000000001';
const ID = '77000000-0000-4000-8000-000000000001';

/** APK 0.1.3 was built with device steps 1 to 18. */
const installed = deviceMigrations.filter((m) => m.version <= 18);

it('upgrades a 0.1.3 phone without losing what is waiting to send or what it holds', async () => {
  const db = await openTestDeviceDb();
  await prepareDeviceDb(db, installed);
  await enqueue(db, { entity: 'attendance_entries', recordId: ID, authorId: USER, payload: { note: 'kept' } });
  await db.run(`insert into device_files (kind, id, bytes) values ('report-photos', ?, ?)`, [ID, new Uint8Array([1, 2, 3])]);
  await db.run(
    `insert into mirror_sites (id, name, address, latitude, longitude, geofence_radius_m, status)
     values (?, 'Kothrud', 'Pune', 18.52, 73.85, 200, 'active')`,
    [SITE],
  );
  await db.run(`insert into mirror_state (id, user_id, refreshed_at) values (1, ?, '2026-12-17T08:00:00.000Z')`, [USER]);

  await prepareDeviceDb(db, deviceMigrations);

  expect(await readUserVersion(db)).toBe(deviceMigrations.at(-1)!.version);
  expect(await listRecords(db, USER, 'attendance_entries')).toEqual([
    expect.objectContaining({ recordId: ID, status: 'pending', payload: expect.objectContaining({ note: 'kept' }) }),
  ]);
  expect(await db.all(`select kind, id, length(bytes) as size from device_files`)).toEqual([{ kind: 'report-photos', id: ID, size: 3 }]);
  expect(await readSites(db, USER)).toEqual([expect.objectContaining({ id: SITE, approvalStatus: 'approved' })]);
});
