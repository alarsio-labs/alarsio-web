import { readRegister, saveMark } from '../../attendance/register-store';
import { checkInVisit } from '../../attendance/visit';
import { listVisits, saveCheckIn } from '../../attendance/visit-store';
import type { DeviceDb } from '../../db/device-db';
import { deviceMigrations } from '../../db/migrations';
import { prepareDeviceDb } from '../../db/prepare-device-db';
import { openTestDeviceDb } from '../../db/test-support/sqljs-device-db';
import { findReport, listUnfinished, saveReport } from '../../reports/report-store';
import { istDate, readSites } from '../../sync/pull';
import { readToday } from '../read-today';

// expo-crypto is stubbed under jest-expo, so a counter stands in for randomUUID.
jest.mock('expo-crypto', () => {
  let n = 0;
  return { randomUUID: () => `aaaaaaaa-0000-4000-8000-${String((n += 1)).padStart(12, '0')}` };
});

const USER = '11111111-0000-4000-8000-00000000000a';
const ORG = '22222222-0000-4000-8000-000000000001';
const TODAY = '2026-12-06';
const YESTERDAY = '2026-12-05';
const NOW = new Date('2026-12-06T04:00:00.000Z'); // 09:30 IST
const uuid = (prefix: string, n: number) => `${prefix}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const siteId = (i: number) => uuid('51000000', i + 1);
const workerId = (i: number, w: number) => uuid('52000000', i * 10 + w);
const FIELDS = { headcount: '5', workDone: 'Slab', blockers: '', seriousBlocker: false, safetyIncident: false, nextDayPlan: '', work: {} };
const PRESENT = { status: 'present', overtimeHours: 0, note: null } as const;
const FIX = { kind: 'located', lat: 12.9, lng: 77.6, reason: null } as const;

/** Seeds `n` sites with two rostered workers each, and a different state on the first three. */
async function seed(db: DeviceDb, n: number): Promise<void> {
  await db.run(`insert into mirror_state (id, user_id, refreshed_at) values (1, ?, 'x')`, [USER]);
  for (let i = 0; i < n; i += 1) {
    await db.run(
      `insert into mirror_sites (id, name, address, latitude, longitude, geofence_radius_m, status, org_id)
       values (?, ?, 'a', 12.9, 77.6, 100, 'active', ?)`,
      [siteId(i), `Site ${String(i).padStart(2, '0')}`, ORG],
    );
    for (const w of [1, 2]) {
      await db.run(
        `insert into mirror_roster (assignment_id, worker_id, site_id, code, name, trade, assigned_on)
         values (?, ?, ?, ?, ?, 'mason', '2026-11-01')`,
        [uuid('53000000', i * 10 + w), workerId(i, w), siteId(i), `W${i}${w}`, `Worker ${i}${w}`],
      );
    }
  }
}

async function seedStates(db: DeviceDb): Promise<void> {
  const ref = (i: number) => ({ id: siteId(i), orgId: ORG });

  // Site 0: checked in today, one worker marked, a report today, and a draft from yesterday.
  await saveCheckIn(db, USER, checkInVisit(ref(0), FIX, NOW), NOW);
  await saveMark(db, USER, ref(0), TODAY, workerId(0, 1), PRESENT, NOW);
  await saveReport(db, USER, ref(0), TODAY, FIELDS, 'submitted', {}, NOW);
  await saveReport(db, USER, ref(0), YESTERDAY, FIELDS, 'draft', {}, NOW);

  // Site 1: one worker approved by the server, and the server's copy of today's report.
  await db.run(
    `insert into mirror_approved_days (entry_id, site_id, worker_id, work_date, status, overtime_hundredths, approved_at)
     values (?, ?, ?, ?, 'present', 0, 'x')`,
    [uuid('54000000', 1), siteId(1), workerId(1, 1), TODAY],
  );
  await db.run(
    `insert into mirror_report_status (id, site_id, report_date, status, headcount, work_done, serious_blocker, safety_incident)
     values (?, ?, ?, 'submitted', 4, 'Brick work', 0, 0)`,
    [uuid('55000000', 1), siteId(1), TODAY],
  );

  // Site 2: an open visit from yesterday (not today), both workers marked.
  const yesterdayVisit = new Date(NOW.getTime() - 86_400_000);
  await saveCheckIn(db, USER, checkInVisit(ref(2), FIX, yesterdayVisit), yesterdayVisit);
  await saveMark(db, USER, ref(2), TODAY, workerId(2, 1), PRESENT, NOW);
  await saveMark(db, USER, ref(2), TODAY, workerId(2, 2), PRESENT, NOW);
}

/** The same figures, built the old way: one call per site to each owning module's reader. */
async function perSite(db: DeviceDb) {
  const sites = await readSites(db, USER);
  const rows = [];
  for (const site of sites) {
    const visits = await listVisits(db, USER, site.id);
    const register = await readRegister(db, USER, site.id, TODAY);
    rows.push({
      site,
      checkedIn: visits.some((v) => istDate(v.visit.checkIn.at) === TODAY),
      register: {
        marked: register.rows.filter((r) => r.entry !== null || r.approved !== null).length,
        total: register.rows.length,
      },
      report: await findReport(db, USER, site.id, TODAY),
    });
  }
  const held = new Set(sites.map((s) => s.id));
  const unfinished = (await listUnfinished(db, USER, TODAY)).filter((r) => held.has(r.report.siteId));
  return { sites: rows, unfinished };
}

/** A database that counts the queries it is asked. */
function counting(db: DeviceDb): { db: DeviceDb; count: () => number } {
  let n = 0;
  return {
    db: { ...db, all: (sql, params) => ((n += 1), db.all(sql, params)) },
    count: () => n,
  };
}

describe('readToday', () => {
  let db: DeviceDb;

  beforeEach(async () => {
    db = await openTestDeviceDb();
    await prepareDeviceDb(db, deviceMigrations);
  });

  it('gives what the per-site readers give, for sites in different states', async () => {
    await seed(db, 4);
    await seedStates(db);

    const today = await readToday(db, USER, TODAY);

    expect(today).toEqual(await perSite(db));
    expect(today.sites.map((s) => [s.checkedIn, s.register])).toEqual([
      [true, { marked: 1, total: 2 }],
      [false, { marked: 1, total: 2 }],
      [false, { marked: 2, total: 2 }],
      [false, { marked: 0, total: 2 }],
    ]);
    expect(today.sites[1]?.report?.report.workDone).toBe('Brick work');
    expect(today.unfinished.map((r) => r.report.reportDate)).toEqual([YESTERDAY]);
  });

  it('shows nothing for a phone that holds another user’s mirror', async () => {
    await seed(db, 2);

    expect(await readToday(db, '99999999-0000-4000-8000-000000000009', TODAY)).toEqual({ sites: [], unfinished: [] });
  });

  it('asks the database the same number of questions for 1 site and for 10', async () => {
    const queries = async (sites: number) => {
      const fresh = await openTestDeviceDb();
      await prepareDeviceDb(fresh, deviceMigrations);
      await seed(fresh, sites);
      const counted = counting(fresh);
      await readToday(counted.db, USER, TODAY);
      return counted.count();
    };

    const one = await queries(1);

    expect(one).toBeGreaterThan(0);
    expect(await queries(10)).toBe(one);
  });
});
