import type { DeviceDb } from '../../db/device-db';
import { deviceMigrations } from '../../db/migrations';
import { prepareDeviceDb } from '../../db/prepare-device-db';
import { openTestDeviceDb } from '../../db/test-support/sqljs-device-db';
import i18n from '../../i18n';
import { saveMovement } from '../../materials/movement-store';
import { addPhoto, type PhotoFiles } from '../../reports/photo-store';
import { findReport, saveReport } from '../../reports/report-store';
import { enqueue } from '../../sync/outbox';
import { runPull } from '../../sync/pull';
import { buildDaySlip } from '../day-slip';
import { checkInVisit, checkOutVisit, type Placement } from '../visit';
import { findOpenVisit, saveCheckIn, saveCheckOut } from '../visit-store';

// jest-expo stubs expo-crypto, so a counter stands in for randomUUID.
jest.mock('expo-crypto', () => {
  let n = 0;
  return { randomUUID: () => `cccccccc-0000-4000-8000-${String((n += 1)).padStart(12, '0')}` };
});

const USER_A = '11111111-0000-4000-8000-00000000000a';
const USER_B = '22222222-0000-4000-8000-00000000000b';
const ORG = '0a0a0a0a-0000-4000-8000-0000000000a1';
const SITE = { id: '51000000-0000-4000-8000-000000000001', orgId: ORG, name: 'Site A' };
const DAY = '2026-10-20';
const HERE: Placement = { kind: 'located', lat: 18.5204, lng: 73.8567, reason: null };
const T_IN = new Date('2026-10-20T03:40:00.000Z'); // 09:10 IST
const T_OUT = new Date('2026-10-20T12:00:00.000Z'); // 17:30 IST

const worker = (n: number) => `90000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const entry = (n: number, status: string) => ({
  org_id: ORG,
  site_id: SITE.id,
  attendance_date: DAY,
  worker_id: worker(n),
  status,
  overtime_hours: 0,
  note: null,
});

describe('day slip (#183)', () => {
  let db: DeviceDb;

  beforeEach(async () => {
    db = await openTestDeviceDb();
    await prepareDeviceDb(db, deviceMigrations);
  });

  const mark = (n: number, status: string, user = USER_A) =>
    enqueue(db, { entity: 'attendance_entries', recordId: `dddddddd-0000-4000-8000-${String(n).padStart(12, '0')}`, authorId: user, payload: entry(n, status) }, T_IN);

  it('says what the phone knows of the day: visit, headcount and report', async () => {
    const recordId = await saveCheckIn(db, USER_A, checkInVisit(SITE, HERE, T_IN), T_IN);
    const open = await findOpenVisit(db, USER_A, SITE.id);
    await saveCheckOut(db, USER_A, recordId, checkOutVisit(open!.visit, HERE, T_OUT), T_OUT);
    await mark(1, 'present');
    await mark(2, 'present');
    await mark(3, 'half_day');
    await saveReport(db, USER_A, SITE, DAY, { headcount: '3', workDone: 'Slab', blockers: '', seriousBlocker: false, safetyIncident: false, nextDayPlan: '', work: {} }, 'draft', {}, T_OUT);

    expect(await buildDaySlip(db, USER_A, SITE, DAY)).toBe(
      ['Site A · 20 Oct', 'Checked in 09:10 · Checked out 17:30', 'On site: 3 · 1 on a half day', 'Daily report: Draft, saved on this phone'].join('\n'),
    );
  });

  it('says so when the day has no check-in, no attendance and no report', async () => {
    expect(await buildDaySlip(db, USER_A, SITE, DAY)).toBe(
      ['Site A · 20 Oct', 'No check-in', 'Attendance not marked', `Daily report: ${i18n.t('dailyReport.status.notStarted')}`].join('\n'),
    );
  });

  describe('material, cash and photos', () => {
    const CEMENT = 'a1000000-0000-4000-8000-000000000001';
    const RAM = '90000000-0000-4000-8000-0000000000ff';
    const PULLED = new Date('2026-10-20T02:00:00.000Z');
    const server = {
      sites: [{ id: SITE.id, org_id: ORG, name: 'Site A', address: 'Pune', status: 'active', latitude: 18.5, longitude: 73.8, geofence_radius_m: 200, approval_status: 'approved' }],
      materials: [{ material_id: CEMENT, site_id: SITE.id, name: 'Cement', unit: 'bag', low_stock_threshold: 10, balance: 40 }],
      roster: [
        { assignment_id: 'a5000000-0000-4000-8000-000000000001', worker_id: RAM, site_id: SITE.id, worker_code: 'W-1', name: 'Ram', trade: 'mason', assigned_at: '2026-10-01T04:00:00+00:00', unassigned_at: null },
      ],
      approved_days: [],
      month_entries: [],
      report_status: [],
      advances: [{ id: 'ad000000-0000-4000-8000-000000000001', site_id: SITE.id, worker_id: RAM, paid_on: DAY, amount_paise: 20000, note: null, reverses_id: null }],
      work_items: [],
      expense_heads: [], material_requests: [], store_items: [], store_out: [], work_orders: [], vehicles: [], fuel_stock: [], tasks: [], task_comments: [],
      cash_entries: [
        { id: 'ca000000-0000-4000-8000-000000000001', site_id: SITE.id, entry_date: DAY, category: 'wages', amount_paise: 30000, note: null, reverses_id: null, source: 'site' },
        { id: 'ca000000-0000-4000-8000-000000000002', site_id: SITE.id, entry_date: DAY, category: 'received', amount_paise: 100000, note: null, reverses_id: null, source: 'site' },
        { id: 'ca000000-0000-4000-8000-000000000003', site_id: SITE.id, entry_date: '2026-10-19', category: 'food', amount_paise: 99900, note: null, reverses_id: null, source: 'site' },
      ],
      parties: [],
      party_entries: [],
    payment_requests: [],
    };
    const pull = (user = USER_A) =>
      runPull(db, { currentUserId: async () => user, fetchPage: async (kind, _u, after) => (after === null ? server[kind] : []) }, { now: () => PULLED });
    const move = (kind: 'usage' | 'receipt', quantity: string, occurredOn = DAY) =>
      saveMovement(db, USER_A, { materialId: CEMENT, kind, quantity, reason: '', occurredOn }, T_IN);

    it('adds the day’s material used and received, the estimate left, cash and the photo count', async () => {
      await pull();
      await move('usage', '10');
      await move('receipt', '50');
      await saveReport(db, USER_A, SITE, DAY, { headcount: '3', workDone: 'Slab', blockers: '', seriousBlocker: false, safetyIncident: false, nextDayPlan: '', work: {} }, 'draft', {}, T_OUT);
      const report = (await findReport(db, USER_A, SITE.id, DAY))!;
      const files: PhotoFiles = { keep: async (_s, id) => ({ uri: `file:///${id}.jpg`, sizeBytes: 1 }), read: async () => new Uint8Array(), remove: async () => undefined };
      await addPhoto(db, USER_A, report, 'file:///a.jpg', files, T_OUT);
      await addPhoto(db, USER_A, report, 'file:///b.jpg', files, T_OUT);

      expect(await buildDaySlip(db, USER_A, SITE, DAY)).toBe(
        [
          'Site A · 20 Oct',
          'No check-in',
          'Attendance not marked',
          'Cement: used 10 bag · received 50 bag · left about 80 bag',
          'Cash: out ₹300 · advances ₹200 · in ₹1,000',
          'Daily report: Draft, saved on this phone',
          'Photos: 2',
        ].join('\n'),
      );
    });

    it('leaves out material of another day, a rejected movement and another user’s phone data', async () => {
      await pull();
      await move('usage', '5', '2026-10-19');
      const rejected = await move('usage', '7');
      await db.run(`update outbox set status = 'rejected' where record_id = ?`, [rejected.recordId]);

      const slip = await buildDaySlip(db, USER_A, SITE, DAY);
      expect(slip).not.toContain('Cement');

      expect(await buildDaySlip(db, USER_B, SITE, DAY)).not.toContain('Cash');
    });

    it('omits the material and cash lines when the day has none', async () => {
      await pull();
      const slip = await buildDaySlip(db, USER_A, SITE, '2026-10-18');
      expect(slip).not.toContain('Cement');
      expect(slip).not.toContain('Cash');
      expect(slip).not.toContain('Photos');
    });
  });

  it('leaves out another day and another user', async () => {
    await saveCheckIn(db, USER_A, checkInVisit(SITE, HERE, new Date('2026-10-19T03:40:00.000Z')), T_IN);
    await saveCheckIn(db, USER_B, checkInVisit(SITE, HERE, T_IN), T_IN);
    await mark(1, 'present', USER_B);

    const slip = await buildDaySlip(db, USER_A, SITE, DAY);

    expect(slip).toContain('No check-in');
    expect(slip).toContain('Attendance not marked');
  });
});
