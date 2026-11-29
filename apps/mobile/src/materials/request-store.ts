// Saves a material request on the phone and reads this user's requests back. Owner: Materials
// (Nikhil). ADR-063. A request is queued like a movement: outbox first, under the signed-in
// user, and never edited. The phone shows whether it was sent, not the decision (ADR-063 R8).

import type { DeviceDb } from '../db/device-db';
import type { OutboxStatus } from '../sync/entities';
import { enqueue, listRecords, newRecordId } from '../sync/outbox';
import { readMaterials } from '../sync/pull';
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

export interface SiteRequest {
  recordId: string;
  request: MaterialRequest;
  materialName: string;
  unit: string;
  status: OutboxStatus;
  reason: string | null;
}

/** This user's latest requests at one site, newest first. A row that is not a request is skipped. */
export async function loadSiteRequests(db: DeviceDb, userId: string, siteId: string): Promise<SiteRequest[]> {
  const materials = new Map((await readMaterials(db, userId, siteId)).map((m) => [m.id, m]));
  const rows = await listRecords(db, userId, 'material_requests', { limit: READ_LIMIT });
  const found: SiteRequest[] = [];
  for (const row of rows) {
    const request = parseRequestPayload(row.payload);
    const material = request === null ? undefined : materials.get(request.materialId.toLowerCase());
    if (request === null || material === undefined) continue;
    found.push({ recordId: row.recordId, request, materialName: material.name, unit: material.unit, status: row.status, reason: row.reason });
  }
  return found.slice(0, RECENT_COUNT);
}
