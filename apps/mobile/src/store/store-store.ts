// Saves an issue or a return on the phone and works out what the store holds (ADR-092, #479): the last
// pull, plus this user's movements the server's answer does not hold yet. Outbox first, under the user.

import type { DeviceDb } from '../db/device-db';
import type { OutboxStatus } from '../sync/entities';
import { enqueue, listRecords, newRecordId } from '../sync/outbox';
import { mirrorInfo, readStoreItems, readStoreOut, type MirroredStoreItem, type MirroredStoreOut } from '../sync/pull';
import { buildIssue, buildReturn, buildStorePayload, parseStorePayload, StoreError, type ReturnCondition, type StoreMovement } from './store';

const READ_LIMIT = 2000;
const UNSENT: readonly OutboxStatus[] = ['pending', 'syncing', 'failed'];

export interface StoreItem extends MirroredStoreItem {
  low: boolean;
}

export interface StoreOut extends MirroredStoreOut {
  /** Recorded here and not yet on the server. */
  waiting: boolean;
}

export interface SiteStore {
  items: StoreItem[];
  out: StoreOut[];
}

export async function loadSiteStore(db: DeviceDb, userId: string, siteId: string): Promise<SiteStore> {
  const [items, out, records, info] = await Promise.all([
    readStoreItems(db, userId, siteId),
    readStoreOut(db, userId, siteId),
    listRecords(db, userId, 'store_movements', { siteId, limit: READ_LIMIT }),
    mirrorInfo(db),
  ]);
  const byItem = new Map(items.map((i) => [i.id, { ...i }]));
  const byIssue = new Map<string, StoreOut>(out.map((o) => [o.issueId, { ...o, waiting: false }]));
  const pulled = Date.parse(info?.refreshedAt ?? '');

  // Oldest first, so a return finds the issue recorded before it.
  for (const record of [...records].reverse()) {
    const unsent = UNSENT.includes(record.status);
    if (!unsent && !(record.status === 'synced' && Date.parse(record.updatedAt) > pulled)) continue;
    const m = parseStorePayload(record.payload as Record<string, unknown>);
    const item = m ? byItem.get(m.itemId) : undefined;
    if (!m || !item) continue;
    if (m.kind === 'issue') {
      item.inStock -= m.quantity;
      byIssue.set(record.recordId, {
        issueId: record.recordId,
        siteId,
        itemId: item.id,
        itemName: item.name,
        holderName: m.holderName ?? '',
        issuedOn: m.occurredOn,
        dueOn: m.dueOn,
        quantity: m.quantity,
        waiting: unsent,
      });
    } else {
      // A lost item is no longer out, and does not come back to the shelf.
      if (m.condition !== 'lost') item.inStock += m.quantity;
      const issue = byIssue.get(m.issueId ?? '');
      if (issue) issue.quantity -= m.quantity;
    }
  }

  return {
    items: [...byItem.values()].map((i) => ({ ...i, low: i.inStock < i.minQuantity })),
    out: [...byIssue.values()].filter((o) => o.quantity > 0).sort((a, b) => a.issuedOn.localeCompare(b.issuedOn)),
  };
}

async function queue(db: DeviceDb, userId: string, siteId: string, movement: StoreMovement, now: Date): Promise<string> {
  const recordId = newRecordId();
  await enqueue(db, { entity: 'store_movements', recordId, authorId: userId, payload: buildStorePayload(siteId, movement) }, now);
  return recordId;
}

/** Issuing more than the phone shows in stock is allowed: the shelf is the truth, and the screen warns. */
export async function saveIssue(
  db: DeviceDb,
  userId: string,
  siteId: string,
  draft: Parameters<typeof buildIssue>[0],
  now: Date = new Date(),
): Promise<string> {
  const movement = buildIssue(draft);
  const { items } = await loadSiteStore(db, userId, siteId);
  if (!items.some((i) => i.id === movement.itemId)) throw new StoreError('not_found');
  return queue(db, userId, siteId, movement, now);
}

export async function saveReturn(
  db: DeviceDb,
  userId: string,
  siteId: string,
  draft: { issueId: string; quantity: string; condition: ReturnCondition; occurredOn: string },
  now: Date = new Date(),
): Promise<string> {
  const { out } = await loadSiteStore(db, userId, siteId);
  const issue = out.find((o) => o.issueId === draft.issueId);
  if (!issue) throw new StoreError('not_found');
  return queue(db, userId, siteId, buildReturn({ ...draft, itemId: issue.itemId }, issue.quantity), now);
}
