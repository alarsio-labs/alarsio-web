// Saves a material request on the phone and reads this user's requests back. Owner: Materials
// (Nikhil). ADR-063. A request is queued like a movement: outbox first, under the signed-in
// user, and never edited. The office's decision comes
// down with the pull (#476). A photo and the receipt link are queued after what they belong to.

import type { DeviceDb } from '../db/device-db';
import type { OutboxStatus } from '../sync/entities';
import { queuePhoto, type AddQueue, type PhotoFiles } from '../reports/photo-store';
import { PhotoError } from '../reports/photo';
import { enqueue, listRecords, newRecordId } from '../sync/outbox';
import { readMaterials, readMirroredAsks, readSites, type MirroredAsk } from '../sync/pull';
import { MovementError } from './movement';
import { buildRequest, buildRequestPayload, parseRequestPayload, type MaterialRequest, type RequestInput } from './request';

const READ_LIMIT = 2000;
const RECENT_COUNT = 20;

/** Validates a request against what this phone holds, then queues it under the user. Writes nothing on a refusal. */
export async function saveRequest(
  db: DeviceDb,
  userId: string,
  draft: RequestInput,
  now: Date = new Date(),
): Promise<{ recordId: string; request: MaterialRequest }> {
  const request = buildRequest(draft);
  const owned = await readMaterials(db, userId);
  if (!owned.some((m) => m.id === request.materialId.toLowerCase())) throw new MovementError('material_not_found');
  const recordId = newRecordId();
  await enqueue(db, { entity: 'material_requests', recordId, authorId: userId, payload: buildRequestPayload(request) }, now);
  return { recordId, request };
}

export const REQUEST_PHOTOS: AddQueue = {
  table: 'material_request_photo_files',
  entity: 'material_request_photos',
  parentColumn: 'entry_id',
  max: 1,
};

export interface SiteRequest {
  recordId: string;
  request: MaterialRequest;
  materialName: string;
  unit: string;
  /** Where this phone's own copy stands: 'synced' for one that only came down from the server. */
  status: OutboxStatus;
  reason: string | null;
  /** The office's answer as of the last pull; null before the request is there. */
  decision: MirroredAsk['status'] | null;
  declinedFor: string | null;
  /** A receipt is linked, on the server or waiting on this phone. */
  received: boolean;
}

/** The site's requests: this user's unsent and recent ones, then the others the office holds. Newest first. */
export async function loadSiteRequests(db: DeviceDb, userId: string, siteId: string): Promise<SiteRequest[]> {
  const materials = new Map((await readMaterials(db, userId, siteId)).map((m) => [m.id, m]));
  const [rows, asks, links] = await Promise.all([
    listRecords(db, userId, 'material_requests', { limit: READ_LIMIT }),
    readMirroredAsks(db, userId, siteId),
    listRecords(db, userId, 'material_request_receipts', { limit: READ_LIMIT }),
  ]);
  const linked = new Set(links.filter((l) => l.status !== 'rejected' && l.status !== 'conflict').map((l) => l.payload.request_id));
  const byId = new Map(asks.map((a) => [a.id, a]));
  const found: SiteRequest[] = [];
  const add = (recordId: string, request: MaterialRequest, status: OutboxStatus, reason: string | null) => {
    const material = materials.get(request.materialId.toLowerCase());
    if (material === undefined) return;
    const ask = byId.get(recordId);
    found.push({
      recordId,
      request,
      materialName: material.name,
      unit: material.unit,
      status,
      reason,
      decision: ask?.status ?? null,
      declinedFor: ask?.reason ?? null,
      received: (ask?.received ?? false) || linked.has(recordId),
    });
  };
  const own = new Set<string>();
  for (const row of rows) {
    const request = parseRequestPayload(row.payload);
    if (request === null) continue;
    own.add(row.recordId);
    add(row.recordId, request, row.status, row.reason);
  }
  for (const a of asks) {
    if (!own.has(a.id)) add(a.id, { materialId: a.materialId, quantityMilli: a.quantityMilli, note: a.note, neededBy: a.neededBy }, 'synced', null);
  }
  return found.slice(0, RECENT_COUNT);
}

/** Adds the one photo of a request this user saved on this phone. Returns the photo's record id. */
export async function addRequestPhoto(
  db: DeviceDb,
  userId: string,
  siteId: string,
  requestId: string,
  sourceUri: string,
  files: PhotoFiles,
  now: Date = new Date(),
): Promise<string> {
  const id = requestId.toLowerCase();
  const [rows, sites] = await Promise.all([listRecords(db, userId, 'material_requests', { limit: READ_LIMIT }), readSites(db, userId)]);
  const orgId = sites.find((s) => s.id === siteId)?.orgId;
  if (!orgId || !rows.some((r) => r.recordId === id)) throw new PhotoError('not_found');
  return queuePhoto(
    db,
    userId,
    REQUEST_PHOTOS,
    { orgId, siteId, id },
    ({ storagePath, sizeBytes }) => ({
      // Not read by the server's handler: it lets the sync panel open the right site.
      site_id: siteId,
      request_id: id,
      storage_path: storagePath,
      size_bytes: sizeBytes,
      content_type: 'image/jpeg',
    }),
    sourceUri,
    files,
    now,
  );
}

/** Links a receipt this user just saved to the request it answers. The receipt is queued first, so it goes first. */
export async function linkReceipt(
  db: DeviceDb,
  userId: string,
  siteId: string,
  requestId: string,
  transactionId: string,
  now: Date = new Date(),
): Promise<void> {
  await enqueue(
    db,
    {
      entity: 'material_request_receipts',
      recordId: newRecordId(),
      authorId: userId,
      payload: { site_id: siteId, request_id: requestId, transaction_id: transactionId },
    },
    now,
  );
}
