// Saves work done and its photos on the phone, and works out how far each order has got (ADR-092,
// #478): the last pull, plus this user's entries the server's answer does not hold yet.

import type { DeviceDb } from '../db/device-db';
import { MONEY_PHOTO_MAX } from '../party/money-photo';
import { PhotoError } from '../reports/photo';
import { queuePhoto, type AddQueue, type PhotoFiles } from '../reports/photo-store';
import type { OutboxStatus } from '../sync/entities';
import { enqueue, listRecords, newRecordId } from '../sync/outbox';
import { mirrorInfo, readSites, readWorkOrders, type MirroredWorkOrder } from '../sync/pull';
import { buildWorkEntry, buildWorkPayload, parseWorkPayload, WorkError } from './work';

const READ_LIMIT = 500;
const UNSENT: readonly OutboxStatus[] = ['pending', 'syncing', 'failed'];

/** The server allows 3 photos per entry, as it does per bill. */
export const WORK_PHOTOS: AddQueue = {
  table: 'work_entry_photo_files',
  entity: 'work_entry_photos',
  parentColumn: 'entry_id',
  max: MONEY_PHOTO_MAX,
};

export interface SiteWorkEntry {
  recordId: string;
  order: MirroredWorkOrder;
  quantity: number;
  entryDate: string;
  status: OutboxStatus;
}

export interface SiteWork {
  orders: MirroredWorkOrder[];
  /** Recorded on this phone by this user, newest first. */
  entries: SiteWorkEntry[];
}

export async function loadSiteWork(db: DeviceDb, userId: string, siteId: string): Promise<SiteWork> {
  const [mirrored, records, info] = await Promise.all([
    readWorkOrders(db, userId, siteId),
    listRecords(db, userId, 'work_entries', { siteId, limit: READ_LIMIT }),
    mirrorInfo(db),
  ]);
  const orders = new Map(mirrored.map((o) => [o.id, { ...o }]));
  const pulled = Date.parse(info?.refreshedAt ?? '');
  const entries: SiteWorkEntry[] = [];

  for (const record of records) {
    const e = parseWorkPayload(record.payload as Record<string, unknown>);
    const order = e ? orders.get(e.orderId) : undefined;
    if (!e || !order) continue;
    if (UNSENT.includes(record.status) || (record.status === 'synced' && Date.parse(record.updatedAt) > pulled)) {
      order.doneMilli += Math.round(e.quantity * 1000);
    }
    entries.push({ recordId: record.recordId, order, quantity: e.quantity, entryDate: e.entryDate, status: record.status });
  }

  return { orders: [...orders.values()], entries };
}

/** Work above the order's quantity is saved: it happened. The screen warns. */
export async function saveWork(
  db: DeviceDb,
  userId: string,
  siteId: string,
  draft: Parameters<typeof buildWorkEntry>[0],
  now: Date = new Date(),
): Promise<string> {
  const entry = buildWorkEntry(draft);
  const orders = await readWorkOrders(db, userId, siteId);
  if (!orders.some((o) => o.id === entry.orderId)) throw new WorkError('not_found');
  const recordId = newRecordId();
  await enqueue(db, { entity: 'work_entries', recordId, authorId: userId, payload: buildWorkPayload(siteId, entry) }, now);
  return recordId;
}

/** Adds a photo to an entry this user saved on this phone at this site. */
export async function addWorkPhoto(
  db: DeviceDb,
  userId: string,
  siteId: string,
  entryId: string,
  sourceUri: string,
  files: PhotoFiles,
  now: Date = new Date(),
): Promise<string> {
  const id = entryId.toLowerCase();
  const [records, sites] = await Promise.all([listRecords(db, userId, 'work_entries', { siteId, limit: READ_LIMIT }), readSites(db, userId)]);
  const orgId = sites.find((s) => s.id === siteId)?.orgId;
  if (!orgId || !records.some((r) => r.recordId === id)) throw new PhotoError('not_found');

  return queuePhoto(
    db,
    userId,
    WORK_PHOTOS,
    { orgId, siteId, id },
    ({ storagePath, sizeBytes }) => ({
      // `site_id` is not read by the server: it lets the sync panel open the right site.
      site_id: siteId,
      entry_id: id,
      storage_path: storagePath,
      size_bytes: sizeBytes,
      content_type: 'image/jpeg',
    }),
    sourceUri,
    files,
    now,
  );
}
