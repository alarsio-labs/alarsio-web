import type { DeviceDb } from '../../db/device-db';
import { deviceMigrations } from '../../db/migrations';
import { prepareDeviceDb } from '../../db/prepare-device-db';
import { openTestDeviceDb } from '../../db/test-support/sqljs-device-db';
import type { PhotoFiles } from '../../reports/photo-store';
import { applyVerdicts, claimBatch, getStatus, listRecords, requeueModuleOff } from '../../sync/outbox';
import { runPull, type MirrorSource } from '../../sync/pull';
import { addTaskPhoto, loadSiteTasks, markTaskDone, saveTaskComment } from '../task-store';
import { daysLate, taskBucket, TaskError } from '../tasks';

jest.mock('expo-crypto', () => {
  let n = 0;
  return { randomUUID: () => `eeeeeeee-0000-4000-8000-${String((n += 1)).padStart(12, '0')}` };
});

const USER = '11111111-0000-4000-8000-00000000000a';
const OTHER = '11111111-0000-4000-8000-00000000000b';
const ORG = '0a0a0a0a-0000-4000-8000-0000000000a1';
const SITE = '51000000-0000-4000-8000-000000000001';
const OLD = 'c1000000-0000-4000-8000-000000000001';
const TODAY = 'c1000000-0000-4000-8000-000000000002';
const DONE = 'c1000000-0000-4000-8000-000000000003';
const NOW = new Date('2026-12-29T06:00:00Z');

const task = (id: string, title: string, due_on: string, done_at: string | null = null) => ({ id, site_id: SITE, title, due_on, done_at });

const source: MirrorSource = {
  currentUserId: async () => USER,
  fetchPage: async (kind, _user, after) => {
    if (after !== null) return [];
    if (kind === 'sites') {
      return [{ id: SITE, org_id: ORG, name: 'Kothrud', address: 'Pune', status: 'active', latitude: 18.5, longitude: 73.8, geofence_radius_m: 200, approval_status: 'approved' }];
    }
    if (kind === 'tasks') {
      return [task(OLD, 'Order sand', '2026-12-26'), task(TODAY, 'Check scaffold', '2026-12-29'), task(DONE, 'Lock store', '2026-12-20', '2026-12-21T05:00:00+00:00')];
    }
    if (kind === 'task_comments') {
      return [{ id: 'd1000000-0000-4000-8000-000000000001', task_id: OLD, author_id: OTHER, body: 'Which vendor?', created_at: '2026-12-27T05:00:00+00:00' }];
    }
    return [];
  },
  moduleOn: async () => true,
};

const files: PhotoFiles = {
  keep: async (_uri, id) => ({ uri: `file:///${id}.jpg`, sizeBytes: 1000 }),
  read: async () => new Uint8Array(),
  remove: async () => undefined,
};

describe('team tasks on the phone (#481)', () => {
  let db: DeviceDb;
  const load = () => loadSiteTasks(db, USER, SITE, NOW);
  const one = async (id: string) => (await load()).find((t) => t.id === id)!;

  beforeEach(async () => {
    db = await openTestDeviceDb();
    await prepareDeviceDb(db, deviceMigrations);
    await runPull(db, source);
  });

  it('counts days late on India’s date', () => {
    expect(daysLate('2026-12-26', false, '2026-12-29')).toBe(3);
    expect(daysLate('2026-12-26', true, '2026-12-29')).toBe(0);
    expect(taskBucket('2026-12-30', false, '2026-12-29')).toBe('upcoming');
  });

  it('turns a day late at India’s midnight, not at UTC midnight', async () => {
    const late = await loadSiteTasks(db, USER, SITE, new Date('2026-12-29T19:00:00Z'));
    expect(late.find((t) => t.id === TODAY)).toMatchObject({ bucket: 'overdue', daysLate: 1 });
  });

  it('lists overdue, due today and done with their comments', async () => {
    expect(await one(OLD)).toMatchObject({ bucket: 'overdue', daysLate: 3, comments: [{ body: 'Which vendor?', mine: false }] });
    expect((await one(TODAY)).bucket).toBe('due_today');
    expect((await one(DONE)).bucket).toBe('done');
  });

  it('keeps a comment, a photo and a completion with no signal', async () => {
    await saveTaskComment(db, USER, SITE, OLD, '  Ordered  ', NOW);
    await addTaskPhoto(db, USER, SITE, OLD, 'file:///tmp.jpg', files, NOW);
    await markTaskDone(db, USER, SITE, OLD, NOW);

    expect(await one(OLD)).toMatchObject({ bucket: 'done', daysLate: 0, photoCount: 1, doneStatus: 'pending' });
    expect((await one(OLD)).comments[1]).toMatchObject({ body: 'Ordered', mine: true, status: 'pending' });
    const [completion] = await listRecords(db, USER, 'task_completions', { siteId: SITE });
    expect(completion).toMatchObject({ recordId: OLD, payload: { done_at: NOW.toISOString() } });
    const [photo] = await listRecords(db, USER, 'task_photos', { siteId: SITE });
    expect(photo?.payload).toMatchObject({ task_id: OLD, content_type: 'image/jpeg' });
    expect((photo?.payload as { storage_path: string }).storage_path.startsWith(`${ORG}/${SITE}/${OLD}/`)).toBe(true);
  });

  it('refuses an empty comment and a task that is not on the phone', async () => {
    await expect(saveTaskComment(db, USER, SITE, OLD, '   ', NOW)).rejects.toThrow(TaskError);
    await expect(markTaskDone(db, USER, SITE, ORG, NOW)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('sends a comment refused while the module was off again once it is on', async () => {
    const id = await saveTaskComment(db, USER, SITE, OLD, 'Ordered', NOW);
    await claimBatch(db, USER);
    await applyVerdicts(db, [{ entity: 'task_comments', record_id: id, verdict: 'rejected', reason: 'module_off' }]);
    expect((await getStatus(db, 'task_comments', id))?.status).toBe('rejected');
    await requeueModuleOff(db, USER, NOW);
    expect((await getStatus(db, 'task_comments', id))?.status).toBe('pending');
  });
});
