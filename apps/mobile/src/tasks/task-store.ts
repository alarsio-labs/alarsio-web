// A site's tasks, with no signal needed (ADR-092, #481): the last pull, plus this user's comments,
// completions and photos still on the phone. Every save goes to the outbox first.

import type { DeviceDb } from '../db/device-db';
import { PhotoError } from '../reports/photo';
import { queuePhoto, type AddQueue, type PhotoFiles } from '../reports/photo-store';
import { isRefused, type OutboxStatus } from '../sync/entities';
import { enqueue, listRecords, newRecordId } from '../sync/outbox';
import { istDate, readSites, readTaskComments, readTasks } from '../sync/pull';
import { commentBody, daysLate, taskBucket, TaskError, type TaskBucket } from './tasks';

const READ_LIMIT = 500;

/** The server allows 10 photos per task. */
export const TASK_PHOTOS: AddQueue = {
  table: 'task_photo_files',
  entity: 'task_photos',
  parentColumn: 'task_id',
  max: 10,
};

export interface TaskComment {
  id: string;
  body: string;
  mine: boolean;
  createdAt: string;
  /** Set while this phone's copy is the only proof of it: waiting or refused. */
  status?: OutboxStatus;
}

export interface SiteTask {
  id: string;
  title: string;
  dueOn: string;
  bucket: TaskBucket;
  daysLate: number;
  comments: TaskComment[];
  /** How the completion saved on this phone stands. Absent when none was. */
  doneStatus?: OutboxStatus;
  /** Photos this phone saved for the task. */
  photoCount: number;
}

export async function loadSiteTasks(db: DeviceDb, userId: string, siteId: string, now: Date = new Date()): Promise<SiteTask[]> {
  const [mirrored, comments, sent, completions, photos] = await Promise.all([
    readTasks(db, userId, siteId),
    readTaskComments(db, userId, siteId),
    listRecords(db, userId, 'task_comments', { siteId, limit: READ_LIMIT }),
    listRecords(db, userId, 'task_completions', { siteId, limit: READ_LIMIT }),
    listRecords(db, userId, 'task_photos', { siteId, limit: READ_LIMIT }),
  ]);
  const user = userId.toLowerCase();
  const today = istDate(now.toISOString());
  const pulled = new Set(comments.map((c) => c.id));
  const payloadOf = (r: { payload: unknown }) => r.payload as Record<string, unknown>;

  return mirrored.map((task) => {
    const completion = completions.find((c) => c.recordId === task.id);
    const done = task.doneAt !== null || (completion !== undefined && !isRefused(completion.status));
    const list: TaskComment[] = comments
      .filter((c) => c.taskId === task.id)
      .map((c) => ({ id: c.id, body: c.body, mine: c.authorId === user, createdAt: c.createdAt }));
    // Saved here and not in the last pull, newest last.
    for (const record of [...sent].reverse()) {
      const p = payloadOf(record);
      if (p.task_id !== task.id || pulled.has(record.recordId) || typeof p.body !== 'string') continue;
      list.push({ id: record.recordId, body: p.body, mine: true, createdAt: record.updatedAt, status: record.status });
    }
    return {
      id: task.id,
      title: task.title,
      dueOn: task.dueOn,
      bucket: taskBucket(task.dueOn, done, today),
      daysLate: daysLate(task.dueOn, done, today),
      comments: list,
      doneStatus: completion?.status,
      photoCount: photos.filter((r) => payloadOf(r).task_id === task.id).length,
    };
  });
}

async function ownTask(db: DeviceDb, userId: string, siteId: string, taskId: string) {
  const task = (await readTasks(db, userId, siteId)).find((t) => t.id === taskId);
  if (!task) throw new TaskError('not_found');
  return task;
}

export async function saveTaskComment(db: DeviceDb, userId: string, siteId: string, taskId: string, text: string, now: Date = new Date()): Promise<string> {
  const body = commentBody(text);
  await ownTask(db, userId, siteId, taskId);
  const recordId = newRecordId().toLowerCase();
  // `site_id` is not read by the server: it lets the sync panel open the right site.
  await enqueue(db, { entity: 'task_comments', recordId, authorId: userId, payload: { site_id: siteId, task_id: taskId, body } }, now);
  return recordId;
}

/** The record id is the task's own, so a second tap changes nothing. */
export async function markTaskDone(db: DeviceDb, userId: string, siteId: string, taskId: string, now: Date = new Date()): Promise<void> {
  await ownTask(db, userId, siteId, taskId);
  await enqueue(db, { entity: 'task_completions', recordId: taskId, authorId: userId, payload: { site_id: siteId, done_at: now.toISOString() } }, now);
}

export async function addTaskPhoto(
  db: DeviceDb,
  userId: string,
  siteId: string,
  taskId: string,
  sourceUri: string,
  files: PhotoFiles,
  now: Date = new Date(),
): Promise<string> {
  await ownTask(db, userId, siteId, taskId);
  const orgId = (await readSites(db, userId)).find((s) => s.id === siteId)?.orgId;
  if (!orgId) throw new PhotoError('not_found');

  return queuePhoto(
    db,
    userId,
    TASK_PHOTOS,
    { orgId, siteId, id: taskId },
    ({ storagePath, sizeBytes }) => ({
      site_id: siteId,
      task_id: taskId,
      storage_path: storagePath,
      size_bytes: sizeBytes,
      content_type: 'image/jpeg',
    }),
    sourceUri,
    files,
    now,
  );
}
