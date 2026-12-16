// Saves parties and their bills on the phone and reads this user's account books back. Owner: Offline
// Sync (Nikhil). ADR-085, ADR-020.
//
// A bill is append-only, like the ledger it feeds: a mistake is cancelled by a second record that
// points at the first, never by an edit. Every save and read is under the signed-in user, so another
// user on a shared phone sees none of it. Parties belong to the organisation, so the list joins what
// this user saved here with what the mirror holds; the bills are those of one site.

import type { DeviceDb } from '../db/device-db';
import { enqueue, listRecords, newRecordId } from '../sync/outbox';
import { istDate, readParties, readSitePartyEntries } from '../sync/pull';
import {
  PartyError,
  buildBill,
  buildBillPayload,
  buildPartyPayload,
  cleanPartyName,
  isWaiting,
  parseBillPayload,
  parsePartyPayload,
  partyBalance,
  sameName,
  type BillInput,
  type BillLine,
  type PartyBalance,
} from './party';

/** Records read back. The outbox keeps synced rows, so this is a cap, not a filter. */
const READ_LIMIT = 500;

export interface KnownParty {
  id: string;
  name: string;
}

/** A record the server refused is not a party. */
const refused = (status: string) => status === 'rejected' || status === 'conflict';

/** The organisation's parties as this phone knows them: saved here, or in the mirror. By name. */
async function knownParties(db: DeviceDb, userId: string): Promise<KnownParty[]> {
  const [rows, mirrored] = await Promise.all([listRecords(db, userId, 'parties', { limit: READ_LIMIT }), readParties(db, userId)]);
  const saved = rows.flatMap((row) => {
    const name = refused(row.status) ? null : parsePartyPayload(row.payload);
    return name === null ? [] : [{ id: row.recordId, name }];
  });
  // The outbox keeps a synced row under the server's id, so the same party is not listed twice.
  const known = new Set(saved.map((p) => p.id));
  return [...saved, ...mirrored.filter((p) => !known.has(p.id))].sort((a, b) => a.name.localeCompare(b.name));
}

/** Validates a name, then queues a new party under the user. Throws PartyError, writing nothing, for anything the rules refuse. */
export async function saveParty(db: DeviceDb, userId: string, siteId: string, rawName: string, now: Date = new Date()): Promise<string> {
  const name = cleanPartyName(rawName);
  if ((await knownParties(db, userId)).some((p) => sameName(p.name, name))) throw new PartyError('name_taken');
  const recordId = newRecordId();
  await enqueue(db, { entity: 'parties', recordId, authorId: userId, payload: buildPartyPayload(siteId, name) }, now);
  return recordId;
}

export type BillDraft = Omit<BillInput, 'entryDate'> & {
  /** An Asia/Kolkata day. Today on the phone when left out. */
  entryDate?: string;
};

/** Validates a bill for a party this phone knows, then queues it under the user. */
export async function saveBill(db: DeviceDb, userId: string, siteId: string, draft: BillDraft, now: Date = new Date()): Promise<string> {
  const today = istDate(now.toISOString());
  const bill = buildBill({ ...draft, entryDate: draft.entryDate ?? today }, today);
  if (!(await knownParties(db, userId)).some((p) => p.id === bill.partyId)) throw new PartyError('party_required');
  const recordId = newRecordId();
  await enqueue(db, { entity: 'party_entries', recordId, authorId: userId, payload: buildBillPayload({ ...bill, siteId, reversesId: null }) }, now);
  return recordId;
}

export interface PartyRow extends KnownParty {
  /** What is owed to this party for the bills at this site. */
  balance: PartyBalance;
}

export interface SiteParties {
  parties: PartyRow[];
  /** Bills, payments and cancellations at this site, newest day first. */
  lines: BillLine[];
  /** Lines the server has not confirmed yet. */
  waiting: number;
}

/**
 * The parties of the organisation and the account of each at one site: what this user saved here,
 * plus what the mirror holds that is not in the outbox. A row that is not a bill is skipped.
 */
export async function loadSiteParties(db: DeviceDb, userId: string, siteId: string): Promise<SiteParties> {
  const [parties, rows, mirrored] = await Promise.all([
    knownParties(db, userId),
    listRecords(db, userId, 'party_entries', { siteId, limit: READ_LIMIT }),
    readSitePartyEntries(db, userId, siteId),
  ]);
  const saved = rows.flatMap((row) => {
    const bill = parseBillPayload(row.payload);
    return bill === null ? [] : [{ recordId: row.recordId, status: row.status, reason: row.reason, kind: 'bill' as const, bill }];
  });
  const known = new Set(saved.map((s) => s.recordId));
  const all = [
    ...saved,
    ...mirrored
      .filter((m) => !known.has(m.id))
      .map((m) => ({ recordId: m.id, status: 'synced' as const, reason: null, kind: m.kind, bill: { ...m, reversesId: m.reversesId } })),
  ];
  // A rejected cancellation did not happen, so the bill can be cancelled again.
  const cancelledIds = new Set(all.filter((s) => s.bill.reversesId !== null && s.status !== 'rejected').map((s) => s.bill.reversesId));
  const lines = all
    .map(({ bill, ...row }): BillLine => {
      const cancelled = cancelledIds.has(row.recordId);
      return {
        ...row,
        partyId: bill.partyId,
        entryDate: bill.entryDate,
        amountPaise: bill.amountPaise,
        note: bill.note,
        reversesId: bill.reversesId,
        cancelled,
        canCancel: row.kind === 'bill' && bill.reversesId === null && row.status === 'synced' && !cancelled,
      };
    })
    .sort((a, b) => b.entryDate.localeCompare(a.entryDate));
  return {
    parties: parties.map((p) => ({ ...p, balance: partyBalance(lines, p.id) })),
    lines,
    waiting: lines.filter(isWaiting).length,
  };
}

/**
 * Queues the cancellation of one of this user's bills that the server holds. It repeats the site,
 * party, day and whole amount, as the server requires, so the account nets out.
 */
export async function reverseBill(db: DeviceDb, userId: string, siteId: string, billRecordId: string, now: Date = new Date()): Promise<string> {
  const { lines } = await loadSiteParties(db, userId, siteId);
  const target = lines.find((l) => l.recordId === billRecordId.toLowerCase());
  if (!target || target.kind !== 'bill' || target.reversesId !== null || target.status !== 'synced') throw new PartyError('bill_not_found');
  if (target.cancelled) throw new PartyError('already_cancelled');
  const recordId = newRecordId();
  await enqueue(
    db,
    {
      entity: 'party_entries',
      recordId,
      authorId: userId,
      payload: buildBillPayload({
        siteId,
        partyId: target.partyId,
        entryDate: target.entryDate,
        amountPaise: target.amountPaise,
        note: null,
        reversesId: target.recordId,
      }),
    },
    now,
  );
  return recordId;
}
