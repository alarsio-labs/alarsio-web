// Adds a photo to a report on the phone and reads a report's photos back. Owner:
// Daily Reporting (Anuradha). Issue #81 PR 2, ADR-037. A photo is two things: its
// metadata, an outbox record of entity report_photos saved after its report (so
// the report is sent first), and its file, kept in encrypted device storage and
// queued in report_photo_files until photo-upload.ts puts it in the bucket. A
// photo never blocks its report: nothing here touches the report's record.

import type { DeviceDb } from '../db/device-db';
import type { OutboxStatus } from '../sync/entities';
import { enqueue, getStatus, listRecords, newRecordId } from '../sync/outbox';
import {
  buildPhotoPayload,
  checkPhotoSize,
  PHOTO_CONTENT_TYPE,
  PHOTO_LIMITS,
  PhotoError,
  photoPath,
  type UploadState,
} from './photo';
import { REPORT_PHOTOS, type PhotoQueue } from './photo-upload';
import { parsePayload, type Report } from './report';
import type { StoredReport } from './report-store';

/** The device's retained image storage as the photo flow uses it. */
export interface PhotoFiles {
  /** Stores a picked, compressed image under the photo id. */
  keep(sourceUri: string, photoId: string): Promise<{ uri: string; sizeBytes: number }>;
  read(uri: string): Promise<Uint8Array>;
  /** Removes a kept file. A file already gone is not an error. */
  remove(uri: string): Promise<void>;
}

export interface StoredPhoto {
  recordId: string;
  reportId: string;
  /** The metadata's outbox status, or null if its outbox row is missing. */
  outbox: OutboxStatus | null;
  reason: string | null;
  state: UploadState;
  createdAt: string;
}

/**
 * This user's saved report with that record id, as the phone holds it, or null. Only
 * then may a photo point at it, and its organisation and site come from here, never
 * from what the caller passed, so the path cannot name another report's place.
 */
async function ownReport(db: DeviceDb, userId: string, recordId: string): Promise<Report | null> {
  const records = await listRecords(db, userId, 'daily_reports', { limit: 400 });
  const found = records.find((r) => r.recordId === recordId.toLowerCase());
  return found ? parsePayload(found.payload) : null;
}

/** A queue photos are added to. The names come from code, never from input. */
export interface AddQueue extends PhotoQueue {
  /** The queue's column for what the photo belongs to. */
  parentColumn: 'report_id' | 'entry_id' | 'task_id';
  /** The most photos one parent may have. */
  max: number;
}

/**
 * Keeps a picked image, queues its file and saves its metadata to send. Anything
 * refused throws and leaves nothing behind. `parent` is the saved record the photo
 * belongs to, already checked to be this user's. Returns the photo's record id.
 */
export async function queuePhoto(
  db: DeviceDb,
  userId: string,
  queue: AddQueue,
  parent: { orgId: string; siteId: string; id: string },
  payload: (file: { storagePath: string; sizeBytes: number }) => Record<string, unknown>,
  sourceUri: string,
  files: PhotoFiles,
  now: Date,
): Promise<string> {
  const author = userId.toLowerCase();
  const parentId = parent.id.toLowerCase();
  const [count] = await db.all<{ n: number }>(
    `select count(*) as n from ${queue.table} where author_id = ? and ${queue.parentColumn} = ?`,
    [author, parentId],
  );
  if ((count?.n ?? 0) >= queue.max) throw new PhotoError('too_many');

  const photoId = newRecordId().toLowerCase();
  const kept = await files.keep(sourceUri, photoId);
  const storagePath = photoPath(parent, parentId, photoId);
  const at = now.toISOString();
  let queued = false;
  try {
    checkPhotoSize(kept.sizeBytes);
    // Two steps, not one transaction: enqueue opens its own, and they do not nest.
    // The file row first, so a photo whose metadata is saved always has its file.
    await db.transaction(async () => {
      await db.run(
        `insert into ${queue.table}
           (record_id, author_id, ${queue.parentColumn}, local_uri, storage_path, content_type, size_bytes, created_at, updated_at)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [photoId, author, parentId, kept.uri, storagePath, PHOTO_CONTENT_TYPE, kept.sizeBytes, at, at],
      );
    });
    queued = true;
    await enqueue(
      db,
      { entity: queue.entity, recordId: photoId, authorId: userId, payload: payload({ storagePath, sizeBytes: kept.sizeBytes }) },
      now,
    );
  } catch (error) {
    if (queued) {
      await db.run(`delete from ${queue.table} where record_id = ?`, [photoId]).catch(() => undefined);
    }
    await files.remove(kept.uri).catch(() => undefined);
    throw error;
  }
  return photoId;
}

const REPORT_QUEUE: AddQueue = { ...REPORT_PHOTOS, parentColumn: 'report_id', max: PHOTO_LIMITS.perReport };

/**
 * Adds a photo to this user's saved report (see queuePhoto). Returns the photo's
 * record id.
 */
export async function addPhoto(
  db: DeviceDb,
  userId: string,
  report: StoredReport,
  sourceUri: string,
  files: PhotoFiles,
  now: Date = new Date(),
): Promise<string> {
  if (!userId) throw new PhotoError('not_found');
  const own = await ownReport(db, userId, report.recordId);
  if (!own) throw new PhotoError('report_not_saved');

  const reportId = report.recordId.toLowerCase();
  return queuePhoto(
    db,
    userId,
    REPORT_QUEUE,
    { ...own, id: reportId },
    (file) => buildPhotoPayload({ reportId, ...file }),
    sourceUri,
    files,
    now,
  );
}

/** This user's photos of one report, oldest first, with where each stands. */
export async function listPhotos(db: DeviceDb, userId: string, reportId: string): Promise<StoredPhoto[]> {
  // Without a user there is nothing: never another user's photos (ADR-020).
  if (!userId) return [];
  const rows = await db.all<{ record_id: string; report_id: string; state: UploadState; created_at: string }>(
    `select record_id, report_id, state, created_at from report_photo_files
      where author_id = ? and report_id = ?
      order by created_at, record_id`,
    [userId.toLowerCase(), reportId.toLowerCase()],
  );
  const photos: StoredPhoto[] = [];
  for (const r of rows) {
    const status = await getStatus(db, 'report_photos', r.record_id);
    photos.push({
      recordId: r.record_id,
      reportId: r.report_id,
      outbox: status?.status ?? null,
      reason: status?.reason ?? null,
      state: r.state,
      createdAt: r.created_at,
    });
  }
  return photos;
}
