// Photos of this user's supplier bills, payment requests and other expenses. Owner: Offline Sync (Nikhil). ADR-088.
// Saved like a report photo: the encrypted file and its queue row first, then the metadata in the
// outbox, after its bill or request, so that is sent first. Photos are only added.

import type { DeviceDb } from '../db/device-db';
import i18n from '../i18n';
import { photoErrorText, PhotoError, photoStatusText, type PhotoTone, type UploadState } from '../reports/photo';
import { queuePhoto, type AddQueue, type PhotoFiles, type StoredPhoto } from '../reports/photo-store';
import type { OutboxStatus } from '../sync/entities';
import { listRecords } from '../sync/outbox';
import { readSites } from '../sync/pull';

const t = i18n.t.bind(i18n);

/** The server's limit per bill or request (money_photos_check_limit). */
export const MONEY_PHOTO_MAX = 3;

export const MONEY_PHOTOS: AddQueue = {
  table: 'money_photo_files',
  entity: 'money_photos',
  parentColumn: 'entry_id',
  max: MONEY_PHOTO_MAX,
};

/** A fuel purchase is a party bill with the fuel movement's id (#480). */
export type PhotoKind = 'bill' | 'request' | 'expense' | 'fuel';

const ENTITY_OF = { bill: 'party_entries', request: 'payment_requests', expense: 'cash_entries', fuel: 'fuel_movements' } as const;

export type MoneyPhoto = Omit<StoredPhoto, 'reportId' | 'outbox'> & { outbox: OutboxStatus };

/**
 * Adds a photo to a bill or payment request this user saved on this phone at this site. Anything
 * refused throws a PhotoError and leaves nothing behind. Returns the photo's record id.
 */
export async function addMoneyPhoto(
  db: DeviceDb,
  userId: string,
  siteId: string,
  kind: PhotoKind,
  recordId: string,
  sourceUri: string,
  files: PhotoFiles,
  now: Date = new Date(),
): Promise<string> {
  const id = recordId.toLowerCase();
  const entity = ENTITY_OF[kind];
  const [rows, sites] = await Promise.all([listRecords(db, userId, entity, { siteId, limit: 500 }), readSites(db, userId)]);
  const orgId = sites.find((s) => s.id === siteId)?.orgId;
  if (!orgId || !rows.some((r) => r.recordId === id)) throw new PhotoError('not_found');

  return queuePhoto(
    db,
    userId,
    MONEY_PHOTOS,
    { orgId, siteId, id },
    ({ storagePath, sizeBytes }) => ({
      // Not read by the server: it lets the sync panel open the right site.
      site_id: siteId,
      bill_id: kind === 'bill' || kind === 'fuel' ? id : null,
      request_id: kind === 'request' ? id : null,
      ...(kind === 'expense' ? { cash_entry_id: id } : {}),
      storage_path: storagePath,
      size_bytes: sizeBytes,
      content_type: 'image/jpeg',
    }),
    sourceUri,
    files,
    now,
  );
}

/** This user's photos by the record they belong to, oldest first. */
export async function listMoneyPhotos(db: DeviceDb, userId: string, queue: AddQueue = MONEY_PHOTOS): Promise<Record<string, MoneyPhoto[]>> {
  // Without a user there is nothing: never another user's photos (ADR-020).
  if (!userId) return {};
  // A pruned outbox row was accepted and its file uploaded.
  const rows = await db.all<{ record_id: string; entry_id: string; state: UploadState; outbox: OutboxStatus; reason: string | null; created_at: string }>(
    `select f.record_id, f.entry_id, f.state, f.created_at, o.reason,
            coalesce(o.status, case f.state when 'uploaded' then 'synced' else 'pending' end) as outbox
       from ${queue.table} f
       left join outbox o on o.entity = '${queue.entity}' and o.record_id = f.record_id
      where f.author_id = ?
      order by f.created_at, f.record_id`,
    [userId.toLowerCase()],
  );
  const byEntry: Record<string, MoneyPhoto[]> = {};
  for (const r of rows) {
    (byEntry[r.entry_id] ??= []).push({
      recordId: r.record_id,
      outbox: r.outbox,
      reason: r.reason,
      state: r.state,
      createdAt: r.created_at,
    });
  }
  return byEntry;
}

/** As a report photo, but naming the bill or request where the words name the report. */
export function moneyPhotoStatusText({ outbox, reason, state }: MoneyPhoto): { tone: PhotoTone; text: string } {
  if (outbox === 'failed' && reason === 'missing_parent') return { tone: 'wait', text: t('siteParties.photo.waitingForEntry') };
  if ((outbox === 'rejected' || outbox === 'conflict') && (reason === 'permission_denied' || reason === 'invalid_input')) {
    return { tone: 'attention', text: t('dailyReport.photo.status.attention', { reason: t(`siteParties.photo.reason.${reason}`) }) };
  }
  return photoStatusText(outbox, reason, state);
}

export function moneyPhotoErrorText(error: unknown): string {
  if (error instanceof PhotoError && error.code === 'too_many') return t('siteParties.photo.tooMany', { max: MONEY_PHOTO_MAX });
  if (error instanceof PhotoError && error.code === 'not_found') return t('siteParties.photo.notFound');
  return photoErrorText(error);
}
