import { Stack } from 'expo-router';
import { act, configure, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import type { DeviceDb } from '../../db/device-db';
import { deviceMigrations } from '../../db/migrations';
import { prepareDeviceDb } from '../../db/prepare-device-db';
import { openTestDeviceDb } from '../../db/test-support/sqljs-device-db';
import { saveReport } from '../../reports/report-store';
import type { SyncResultRow } from '../../sync/entities';
import { applyVerdicts, claimBatch, enqueue } from '../../sync/outbox';
import { setActiveSync } from '../../sync/request-sync';
import { tones } from '../../theme';
import { colourOf, inBothSchemes } from '../../ui/test-support/scheme';
import { DailyReportScreen } from '../DailyReportScreen';

// The header title is set through expo-router, which Jest does not load.
jest.mock('expo-router', () => ({ Stack: { Screen: jest.fn(() => null) } }));

const headerTitles = () => jest.mocked(Stack.Screen).mock.calls.map((c) => (c[0] as { options: { title: string } }).options.title);

// jest-expo stubs expo-crypto, so a counter stands in for randomUUID.
jest.mock('expo-crypto', () => {
  let n = 0;
  return { randomUUID: () => `eeeeeeee-0000-4000-8000-${String((n += 1)).padStart(12, '0')}` };
});

// A cold CI runner (no transform cache, sql.js starting up) needs more than Jest's 5 s for the
// first test and RNTL's 1 s for a button to appear. Both are limits on waiting, not on speed.
jest.setTimeout(30_000);
configure({ asyncUtilTimeout: 8_000 });

const USER_A = '11111111-0000-4000-8000-00000000000a';
const USER_B = '22222222-0000-4000-8000-00000000000b';
const ORG = '0a0a0a0a-0000-4000-8000-0000000000a1';
const SITE = '51000000-0000-4000-8000-000000000001';
const NOW = new Date('2026-10-20T12:30:00.000Z'); // 18:00 IST
const TODAY = '2026-10-20';

async function seedSite(db: DeviceDb, user: string, orgId: string | null = ORG) {
  await db.run(
    `insert into mirror_sites (id, org_id, name, address, latitude, longitude, geofence_radius_m, status)
     values (?, ?, 'Kothrud', 'Pune', 18.5204, 73.8567, 200, 'active')`,
    [SITE, orgId],
  );
  await db.run(`insert into mirror_state (id, user_id, refreshed_at) values (1, ?, ?)`, [user, NOW.toISOString()]);
}

const outboxRows = (db: DeviceDb) =>
  db.all<{ record_id: string; author_id: string; status: string; payload: string }>(
    'select record_id, author_id, status, payload from outbox order by seq',
  );

/** What the sender does when the server answers: claim the batch, apply the verdicts. */
async function serverAnswers(db: DeviceDb, user: string, recordId: string, v: SyncResultRow['verdict'], reason: string | null = null) {
  await claimBatch(db, user, NOW);
  await applyVerdicts(db, [{ entity: 'daily_reports', record_id: recordId, verdict: v, reason }], NOW);
}

type Node = NonNullable<typeof screen.root>;

/** The scroll view that holds the pull-to-refresh control. */
function findScrollView(node: Node | null): Node | null {
  if (!node) return null;
  if (node.props.refreshControl) return node;
  for (const child of node.children) {
    const found = typeof child === 'string' ? null : findScrollView(child);
    if (found) return found;
  }
  return null;
}

const FULL = { headcount: '12', workDone: 'Slab poured on level 2', blockers: '', seriousBlocker: false, safetyIncident: false, nextDayPlan: '', work: {} };

describe('DailyReportScreen (#81)', () => {
  let db: DeviceDb;

  beforeEach(async () => {
    db = await openTestDeviceDb();
    await prepareDeviceDb(db, deviceMigrations);
  });

  const show = async (userId = USER_A, date?: string) =>
    render(
      <DailyReportScreen
        openDb={() => Promise.resolve(db)}
        userId={userId}
        siteId={SITE}
        date={date}
        now={() => NOW}
        pollMs={50}
      />,
    );

  const press = async (name: string) => fireEvent.press(await screen.findByRole('button', { name }));
  const type = async (label: string, text: string) => fireEvent.changeText(await screen.findByLabelText(label), text);

  describe('with no signal (AC 1, 2)', () => {
    it('keeps the draft when a quantity cannot be read and the screen is left (ADR-086)', async () => {
      await seedSite(db, USER_A);
      await db.run(`insert into mirror_work_items (id, site_id, name, unit) values (?, ?, 'Brickwork', 'sqft')`, [
        '11000000-0000-4000-8000-000000000001',
        SITE,
      ]);
      const view = await show();
      await type('Headcount', '12');
      await type('Brickwork done today (sqft)', '2,5');
      await view.unmount();

      await waitFor(async () => expect(await outboxRows(db)).toHaveLength(1));
      expect(JSON.parse((await outboxRows(db))[0]!.payload)).toMatchObject({ headcount: 12, work_quantities: null });
    });

    it('shows a closed item only when this report already has a quantity for it', async () => {
      const [used, unused] = ['11000000-0000-4000-8000-000000000001', '11000000-0000-4000-8000-000000000002'];
      await seedSite(db, USER_A);
      for (const [id, name] of [[used, 'Brickwork'], [unused, 'Plaster']]) {
        await db.run(`insert into mirror_work_items (id, site_id, name, unit) values (?, ?, ?, 'sqft')`, [id!, SITE, name!]);
      }
      await saveReport(db, USER_A, { id: SITE, orgId: ORG }, TODAY, { ...FULL, work: { [used!]: '40' } }, 'draft', {}, NOW);
      await db.run(`update mirror_work_items set closed = 1`);
      await show();

      expect(await screen.findByLabelText('Brickwork done today (sqft)')).toBeTruthy();
      expect(screen.queryByLabelText('Plaster done today (sqft)')).toBeNull();
    });

    it('takes a quantity for each open work item and saves it with the draft (ADR-086)', async () => {
      const item = '11000000-0000-4000-8000-000000000001';
      await seedSite(db, USER_A);
      await db.run(`insert into mirror_work_items (id, site_id, name, unit) values (?, ?, 'Brickwork', 'sqft')`, [item, SITE]);
      await show();
      await type('Brickwork done today (sqft)', '40.5');
      await press('Save draft');

      await screen.findByText('Saved on this phone, waiting to send');
      expect(JSON.parse((await outboxRows(db))[0]!.payload)).toMatchObject({ work_quantities: { [item]: 40.5 } });
    });

    it('puts the screen and site in the header', async () => {
      await seedSite(db, USER_A);
      await show();
      await screen.findByText('Kothrud');
      expect(headerTitles()).toContain('Daily report · Kothrud');
    });

    it('saves a draft to the phone and never says it was submitted', async () => {
      await seedSite(db, USER_A);
      await show();
      await type('Headcount', '12');
      await type('Blockers', 'Sand arrived late');
      await press('Save draft');

      await screen.findByText('Saved on this phone, waiting to send');
      expect(screen.queryByText(/^Submitted$/)).toBeNull();
      const rows = await outboxRows(db);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ author_id: USER_A, status: 'pending' });
      expect(JSON.parse(rows[0]!.payload)).toMatchObject({
        org_id: ORG,
        site_id: SITE,
        report_date: TODAY,
        status: 'draft',
        headcount: 12,
        blockers: 'Sand arrived late',
      });
    });

    it('shows the draft again, as typed, after the app is closed and reopened', async () => {
      await seedSite(db, USER_A);
      const first = await show();
      await type('Headcount', '9');
      await type('Work done', 'Shuttering for columns');
      await press('Save draft');
      await screen.findByText('Saved on this phone, waiting to send');
      await first.unmount();

      await show();
      expect((await screen.findByLabelText('Headcount')).props.value).toBe('9');
      expect(screen.getByLabelText('Work done').props.value).toBe('Shuttering for columns');
    });

    it('says "Submitted" only once the server accepts the submit', async () => {
      await seedSite(db, USER_A);
      await show();
      await type('Headcount', '12');
      await type('Work done', 'Slab poured on level 2');
      await press('Submit');

      await screen.findByText('Saved on this phone, waiting to send');
      expect(screen.queryByText('Submitted')).toBeNull();

      const [row] = await outboxRows(db);
      expect(JSON.parse(row!.payload)).toMatchObject({ status: 'submitted' });
      await serverAnswers(db, USER_A, row!.record_id, 'accepted');
      await screen.findByText('Submitted');
    });
  });

  describe('bad input writes nothing (AC 4)', () => {
    it('refuses an empty submit and says what is missing', async () => {
      await seedSite(db, USER_A);
      await show();
      await press('Submit');

      await screen.findByText('Enter the headcount to submit.');
      expect(await outboxRows(db)).toHaveLength(0);
    });

    it.each([['abc'], ['-3'], ['99999']])('refuses the headcount %p', async (headcount) => {
      await seedSite(db, USER_A);
      await show();
      await type('Headcount', headcount);
      await type('Work done', 'Plastering');
      await press('Submit');

      await screen.findByText('Enter the headcount as a whole number from 0 to 1000.');
      expect(await outboxRows(db)).toHaveLength(0);
    });

    it('refuses work done over 4000 characters', async () => {
      await seedSite(db, USER_A);
      await show();
      await type('Headcount', '5');
      await type('Work done', 'x'.repeat(4001));
      await press('Submit');

      await screen.findByText('Keep the work done to 4000 characters or fewer.');
      expect(await outboxRows(db)).toHaveLength(0);
    });
  });

  describe('serious blocker and safety incident (AC 6)', () => {
    it('marks the report as flagged before it is submitted', async () => {
      await seedSite(db, USER_A);
      await show();
      expect(screen.queryByText(/will be flagged to your managers/)).toBeNull();

      await fireEvent(await screen.findByRole('switch', { name: 'Safety incident' }), 'valueChange', true);
      await screen.findByText(/will be flagged to your managers/);
    });

    it('draws the flag in the light or dark setting of the phone', async () => {
      await seedSite(db, USER_A);
      expect(
        await inBothSchemes(
          async () => {
            await show();
            await fireEvent(await screen.findByRole('switch', { name: 'Safety incident' }), 'valueChange', true);
          },
          async () => colourOf(await screen.findByText(/will be flagged to your managers/)),
        ),
      ).toEqual({ light: tones.light.attention.text, dark: tones.dark.attention.text });
    });

    it('asks for the blocker text when a serious blocker is switched on', async () => {
      await seedSite(db, USER_A);
      await show();
      await type('Headcount', '12');
      await type('Work done', 'Slab');
      await fireEvent(await screen.findByRole('switch', { name: 'Serious blocker' }), 'valueChange', true);
      await press('Submit');

      await screen.findByText('Describe the serious blocker.');
      expect(await outboxRows(db)).toHaveLength(0);

      await type('Blockers', 'Crane down since noon');
      await press('Submit');
      await screen.findByText('Saved on this phone, waiting to send');
      expect(JSON.parse((await outboxRows(db))[0]!.payload)).toMatchObject({ serious_blocker: true, blockers: 'Crane down since noon' });
    });
  });

  describe('changing a submitted report (AC 5)', () => {
    it('asks for a reason, offers no draft, and sends the reason with the change', async () => {
      await seedSite(db, USER_A);
      const recordId = await saveReport(db, USER_A, { id: SITE, orgId: ORG }, TODAY, FULL, 'submitted', {}, NOW);
      await serverAnswers(db, USER_A, recordId, 'accepted');
      await show();
      await screen.findByText('Submitted');

      expect(screen.queryByRole('button', { name: 'Save draft' })).toBeNull();
      await type('Headcount', '14');
      await press('Send changes');
      await screen.findByText('Say why you are changing a submitted report.');

      await type('Reason for the change', 'Two came late');
      await press('Send changes');
      await screen.findByText('Saved on this phone, waiting to send');
      const [row] = await outboxRows(db);
      expect(row).toMatchObject({ record_id: recordId, status: 'pending' });
      expect(JSON.parse(row!.payload)).toMatchObject({ headcount: 14, edit_reason: 'Two came late' });
    });

    it('keeps a reviewed report read-only', async () => {
      await seedSite(db, USER_A);
      const recordId = await saveReport(db, USER_A, { id: SITE, orgId: ORG }, TODAY, FULL, 'submitted', {}, NOW);
      await serverAnswers(db, USER_A, recordId, 'conflict', 'reviewed');
      await show();

      await screen.findByText(/A manager already reviewed this report/);
      expect(screen.queryByRole('button', { name: 'Send changes' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Submit' })).toBeNull();
      expect(screen.getByLabelText('Headcount').props.editable).toBe(false);
    });
  });

  // #267, ADR-057: a report only the server holds reaches the phone through the mirror.
  describe('a report from the server (#267)', () => {
    const SERVER_ID = 'd9000000-0000-4000-8000-000000000001';
    const pulled = (status: 'submitted' | 'reviewed' | 'rejected') =>
      db.run(
        `insert into mirror_report_status (id, site_id, report_date, status, review_note, reviewed_at, headcount,
           work_done, blockers, serious_blocker, safety_incident, next_day_plan)
         values (?, ?, ?, ?, 'Add photos of the slab', ?, 20, 'Edited on the web', 'Cement late', 0, 0, 'Level 3')`,
        [SERVER_ID, SITE, TODAY, status, status === 'submitted' ? null : NOW.toISOString()],
      );

    it('fills an untouched form after a pull', async () => {
      await seedSite(db, USER_A);
      await show();
      await screen.findByLabelText('Headcount');
      await pulled('submitted');

      await screen.findByText('Submitted');
      expect(screen.getByLabelText('Headcount').props.value).toBe('20');
      expect(screen.getByLabelText('Work done').props.value).toBe('Edited on the web');
      expect(screen.getByLabelText('Plan for tomorrow').props.value).toBe('Level 3');
    });

    it('never overwrites what is being typed', async () => {
      await seedSite(db, USER_A);
      await show();
      await type('Work done', 'Half a sentence');
      await pulled('submitted');

      await screen.findByText('Submitted');
      expect(screen.getByLabelText('Work done').props.value).toBe('Half a sentence');
      expect(screen.getByLabelText('Headcount').props.value).toBe('');
    });

    it('asks for a reason, and sends the change under the server id', async () => {
      await seedSite(db, USER_A);
      await pulled('submitted');
      await show();
      await screen.findByText('Submitted');

      await type('Headcount', '22');
      await type('Reason for the change', 'Two more came');
      await press('Send changes');

      await screen.findByText('Saved on this phone, waiting to send');
      const [row] = await outboxRows(db);
      expect(row).toMatchObject({ record_id: SERVER_ID, status: 'pending' });
      expect(JSON.parse(row!.payload)).toMatchObject({ headcount: 22, work_done: 'Edited on the web', edit_reason: 'Two more came' });
    });

    it('says a manager sent it back, with the note, and can be sent again', async () => {
      await seedSite(db, USER_A);
      await pulled('rejected');
      await show();

      await screen.findByText(/Add photos of the slab/);
      expect(screen.getByRole('button', { name: 'Send changes' })).toBeTruthy();
    });

    it('is read-only once reviewed', async () => {
      await seedSite(db, USER_A);
      await pulled('reviewed');
      await show();

      await screen.findByText(/A manager already reviewed this report/);
      expect(screen.queryByRole('button', { name: 'Send changes' })).toBeNull();
      expect(screen.getByLabelText('Work done').props.editable).toBe(false);
    });
  });

  describe('pull to refresh', () => {
    afterEach(() => setActiveSync(null));

    it('syncs now and shows the server answer without waiting for the next tick', async () => {
      await seedSite(db, USER_A);
      const recordId = await saveReport(db, USER_A, { id: SITE, orgId: ORG }, TODAY, FULL, 'submitted', {}, NOW);
      // The engine's push and pull, as far as this screen can see: the server answers.
      const retryNow = jest.fn(async () => {
        await serverAnswers(db, USER_A, recordId, 'conflict', 'reviewed');
        return { kind: 'done', batches: 1, records: 1 } as const;
      });
      setActiveSync({ requestSync: jest.fn(), retryNow });
      await render(<DailyReportScreen openDb={() => Promise.resolve(db)} userId={USER_A} siteId={SITE} now={() => NOW} pollMs={0} />);
      await screen.findByText('Saved on this phone, waiting to send');
      await type('Headcount', '15');

      const { refreshControl } = findScrollView(screen.root)?.props ?? {};
      await act(async () => refreshControl.props.onRefresh());

      await screen.findByText(/A manager already reviewed this report/);
      expect(retryNow).toHaveBeenCalledTimes(1);
      expect(screen.getByLabelText('Headcount').props.value).toBe('15');
    });
  });

  describe('server answers in plain words (AC 8)', () => {
    it('says another report for the site and day is already there', async () => {
      await seedSite(db, USER_A);
      const recordId = await saveReport(db, USER_A, { id: SITE, orgId: ORG }, TODAY, FULL, 'submitted', {}, NOW);
      await serverAnswers(db, USER_A, recordId, 'conflict', 'duplicate');
      await show();

      await screen.findByText(/Another report for this site and day is already on the server/);
    });
  });

  describe('whose report (AC 7)', () => {
    it("shows user B an empty form, not user A's report for the same site and day", async () => {
      await seedSite(db, USER_B);
      await saveReport(db, USER_A, { id: SITE, orgId: ORG }, TODAY, FULL, 'submitted', {}, NOW);
      await show(USER_B);

      expect((await screen.findByLabelText('Headcount')).props.value).toBe('');
      expect(screen.getByRole('button', { name: 'Save draft' })).toBeTruthy();
      expect(screen.queryByText('Saved on this phone, waiting to send')).toBeNull();
    });

    it("says the site is not on the phone when the mirror is someone else's", async () => {
      await seedSite(db, USER_A);
      await show(USER_B);

      await screen.findByText(/This site is not on this phone/);
      expect(screen.queryByRole('button', { name: 'Submit' })).toBeNull();
    });
  });

  describe('headcount from the day’s attendance on this phone (#109)', () => {
    const worker = (n: number) => `90000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
    let entryN = 0;

    /** An attendance entry the user saved on this phone, as Attendance's sync handler reads it. */
    async function seedEntry(user: string, n: number, status: string, date = TODAY) {
      entryN += 1;
      await enqueue(
        db,
        {
          entity: 'attendance_entries',
          recordId: `aaaaaaaa-0000-4000-8000-${String(entryN).padStart(12, '0')}`,
          authorId: user,
          payload: { org_id: ORG, site_id: SITE, attendance_date: date, worker_id: worker(n), status, overtime_hours: 0, note: null },
        },
        NOW,
      );
    }

    const reportRows = async () =>
      (await outboxRows(db)).filter((r) => (JSON.parse(r.payload) as Record<string, unknown>).report_date !== undefined);

    it('fills a new report with the number on site, says where it came from, and leaves it editable', async () => {
      await seedSite(db, USER_A);
      for (let n = 1; n <= 12; n += 1) await seedEntry(USER_A, n, 'present');
      await seedEntry(USER_A, 13, 'half_day');
      await seedEntry(USER_A, 14, 'half_day');
      await seedEntry(USER_A, 15, 'absent');
      await seedEntry(USER_A, 16, 'leave');
      await show();

      await screen.findByText('From attendance on this phone: 14 on site (2 half day)');
      const field = screen.getByLabelText('Headcount');
      expect(field.props.value).toBe('14');
      expect(field.props.editable).toBe(true);

      await type('Headcount', '13');
      expect(screen.getByLabelText('Headcount').props.value).toBe('13');
    });

    it('submits the pre-filled number as the headcount', async () => {
      await seedSite(db, USER_A);
      await seedEntry(USER_A, 1, 'present');
      await seedEntry(USER_A, 2, 'present');
      await show();
      await screen.findByText('From attendance on this phone: 2 on site');
      await type('Work done', 'Brickwork on the east wall');
      await press('Submit');

      await screen.findByText('Saved on this phone, waiting to send');
      const [row] = await reportRows();
      expect(JSON.parse(row!.payload)).toMatchObject({ status: 'submitted', headcount: 2 });
    });

    it('leaves the headcount to be typed when the phone holds no attendance for the day', async () => {
      await seedSite(db, USER_A);
      await seedEntry(USER_A, 1, 'present', '2026-10-19');
      await show();

      expect((await screen.findByLabelText('Headcount')).props.value).toBe('');
      expect(screen.queryByText(/From attendance on this phone/)).toBeNull();
    });

    it("keeps a saved report's own headcount, and shows the attendance number beside it", async () => {
      await seedSite(db, USER_A);
      await saveReport(db, USER_A, { id: SITE, orgId: ORG }, TODAY, { ...FULL, headcount: '12' }, 'draft', {}, NOW);
      for (let n = 1; n <= 14; n += 1) await seedEntry(USER_A, n, 'present');
      await show();

      await screen.findByText('From attendance on this phone: 14 on site');
      expect(screen.getByLabelText('Headcount').props.value).toBe('12');
    });

    it("gives user B nothing from user A's attendance on a shared phone", async () => {
      await seedSite(db, USER_B);
      await seedEntry(USER_A, 1, 'present');
      await show(USER_B);

      expect((await screen.findByLabelText('Headcount')).props.value).toBe('');
      expect(screen.queryByText(/From attendance on this phone/)).toBeNull();
    });
  });

  it('asks for a refresh, and saves nothing, for a site pulled before its organisation was known', async () => {
    await seedSite(db, USER_A, null);
    await show();
    await screen.findByText(/Connect once to refresh your sites/);
    await type('Headcount', '3');
    await press('Save draft');

    await waitFor(async () => expect(await outboxRows(db)).toHaveLength(0));
    expect(screen.getAllByText(/Connect once to refresh your sites/).length).toBeGreaterThan(0);
  });

  it('opens an earlier day it is given, and today for a day in the future', async () => {
    await seedSite(db, USER_A);
    await show(USER_A, '2026-10-18');
    await screen.findByText('Report for 18 Oct');

    await screen.unmount();
    await show(USER_A, '2026-10-25');
    await screen.findByText('Report for today, 20 Oct');
  });

  // Phone review, 12 Nov 2026: a database that failed to open was a dead end.
  it('opens the database again on Try again, and shows the report', async () => {
    await seedSite(db, USER_A);
    const openDb = jest.fn<Promise<DeviceDb>, []>().mockRejectedValueOnce(new Error('busy')).mockResolvedValue(db);
    await render(<DailyReportScreen openDb={openDb} userId={USER_A} siteId={SITE} now={() => NOW} pollMs={50} />);

    expect(await screen.findByText('Could not read the records on this phone.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Report for today, 20 Oct')).toBeTruthy();
    expect(openDb).toHaveBeenCalledTimes(2);
  });
});
