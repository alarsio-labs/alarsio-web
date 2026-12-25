// Saves parties and their bills on the phone and reads this user's account books back. Owner: Offline
// Sync (Nikhil). ADR-085, ADR-020.
//
// A bill is append-only, like the ledger it feeds: a mistake is cancelled by a second record that
// points at the first, never by an edit. Every save and read is under the signed-in user, so another
// user on a shared phone sees none of it. Parties belong to the organisation, so the list joins what
// this user saved here with what the mirror holds; the bills are those of one site.

import type { DeviceDb } from '../db/device-db';
import type { OutboxStatus } from '../sync/entities';
import { enqueue, listRecords, newRecordId } from '../sync/outbox';
import { istDate, readAmountsHidden, readParties, readSitePartyEntries, readSitePaymentRequests, readSites } from '../sync/pull';
import {
  PartyError,
  buildBill,
  buildBillPayload,
  buildPartyPayload,
  buildRequest,
  buildRequestPayload,
  cleanPartyName,
  isRefused,
  isWaiting,
  isWaitingStatus,
  parseBillPayload,
  parsePartyPayload,
  parseRequestPayload,
  partyBalance,
  sameName,
  type BillInput,
  type BillLine,
  type PartyBalance,
  type RequestInput,
  type RequestLine,
} from './party';

/** Records read back. The outbox keeps synced rows, so this is a cap, not a filter. */
const READ_LIMIT = 500;

export interface KnownParty {
  id: string;
  name: string;
  /** Where the party's own record stands. 'synced' for a party the mirror holds. */
  status: OutboxStatus;
  reason: string | null;
}

/**
 * The parties of this site's organisation as this phone knows them: saved here, or in the mirror. By
 * name. A party the server refused stays in the list with its reason, so the failure is seen (rule 6).
 */
async function knownParties(db: DeviceDb, userId: string, siteId: string): Promise<KnownParty[]> {
  const [rows, mirrored, sites] = await Promise.all([
    listRecords(db, userId, 'parties', { limit: READ_LIMIT }),
    readParties(db, userId),
    readSites(db, userId),
  ]);
  const orgOf = new Map(sites.map((s) => [s.id, s.orgId]));
  const orgId = orgOf.get(siteId);
  const saved = rows.flatMap((row) => {
    const name = parsePartyPayload(row.payload);
    if (name === null || orgOf.get(String(row.payload.site_id)) !== orgId) return [];
    return [{ id: row.recordId, name, status: row.status, reason: row.reason }];
  });
  // The outbox keeps a synced row under the server's id, so the same party is not listed twice.
  const known = new Set(saved.map((p) => p.id));
  const synced = mirrored
    .filter((p) => p.orgId === orgId && !known.has(p.id))
    .map((p) => ({ id: p.id, name: p.name, status: 'synced' as const, reason: null }));
  return [...saved, ...synced].sort((a, b) => a.name.localeCompare(b.name));
}

/** The parties a new name is checked against, and a new bill may use: not one the server refused. */
const usableParties = async (db: DeviceDb, userId: string, siteId: string) =>
  (await knownParties(db, userId, siteId)).filter((p) => !isRefused(p.status));

/** Validates a name, then queues a new party under the user. Throws PartyError, writing nothing, for anything the rules refuse. */
export async function saveParty(db: DeviceDb, userId: string, siteId: string, rawName: string, now: Date = new Date()): Promise<string> {
  const name = cleanPartyName(rawName);
  if ((await usableParties(db, userId, siteId)).some((p) => sameName(p.name, name))) throw new PartyError('name_taken');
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
  if (!(await usableParties(db, userId, siteId)).some((p) => p.id === bill.partyId)) throw new PartyError('party_required');
  const recordId = newRecordId();
  await enqueue(db, { entity: 'party_entries', recordId, authorId: userId, payload: buildBillPayload({ ...bill, siteId, reversesId: null }) }, now);
  return recordId;
}

/**
 * Validates a payment request for a party this phone knows, then queues it under the user. The office
 * decides on the web; the phone never writes to the books.
 */
export async function saveRequest(db: DeviceDb, userId: string, siteId: string, draft: RequestInput, now: Date = new Date()): Promise<string> {
  const party = (await loadSiteParties(db, userId, siteId)).parties.find((p) => p.id === draft.partyId && !isRefused(p.status));
  if (!party) throw new PartyError('party_required');
  const request = buildRequest(draft, (await readAmountsHidden(db, userId)) ? null : party.balance.owedPaise);
  const recordId = newRecordId();
  await enqueue(db, { entity: 'payment_requests', recordId, authorId: userId, payload: buildRequestPayload(siteId, request) }, now);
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
  /** Payment requests at this site, newest first. */
  requests: RequestLine[];
  /** Parties, lines and requests the server has not confirmed yet. */
  waiting: number;
}

/**
 * The parties of the organisation and the account of each at one site: what this user saved here,
 * plus what the mirror holds that is not in the outbox. A row that is not a bill is skipped. Only a
 * bill this user saved here can be cancelled from the phone: the server lets a supervisor cancel
 * their own bills only, and the office (owner, accountant) cancels any, on the web.
 */
export async function loadSiteParties(db: DeviceDb, userId: string, siteId: string): Promise<SiteParties> {
  const [parties, rows, mirrored, requestRows, mirroredRequests] = await Promise.all([
    knownParties(db, userId, siteId),
    listRecords(db, userId, 'party_entries', { siteId, limit: READ_LIMIT }),
    readSitePartyEntries(db, userId, siteId),
    listRecords(db, userId, 'payment_requests', { siteId, limit: READ_LIMIT }),
    readSitePaymentRequests(db, userId, siteId),
  ]);
  const saved = rows.flatMap((row) => {
    const bill = parseBillPayload(row.payload);
    return bill === null ? [] : [{ recordId: row.recordId, status: row.status, reason: row.reason, kind: 'bill' as const, bill, mine: true }];
  });
  const known = new Set(saved.map((s) => s.recordId));
  const all = [
    ...saved,
    ...mirrored
      .filter((m) => !known.has(m.id))
      .map((m) => ({ recordId: m.id, status: 'synced' as const, reason: null, kind: m.kind, bill: { ...m, reversesId: m.reversesId }, mine: false })),
  ];
  // A refused cancellation (rejected or conflict) did not happen, so the bill can be cancelled again.
  const cancelledIds = new Set(all.filter((s) => s.bill.reversesId !== null && !isRefused(s.status)).map((s) => s.bill.reversesId));
  const lines = all
    .map(({ bill, mine, ...row }): BillLine => {
      const cancelled = cancelledIds.has(row.recordId);
      return {
        ...row,
        partyId: bill.partyId,
        entryDate: bill.entryDate,
        amountPaise: bill.amountPaise,
        note: bill.note,
        reversesId: bill.reversesId,
        cancelled,
        canCancel: mine && row.kind === 'bill' && bill.reversesId === null && row.status === 'synced' && !cancelled,
        canAddPhoto: mine && bill.reversesId === null && !isRefused(row.status) && !cancelled,
      };
    })
    .sort((a, b) => b.entryDate.localeCompare(a.entryDate));
  // What the office decided comes from the mirror; the outbox row says only how sending went.
  const decided = new Map(mirroredRequests.map((m) => [m.id, m]));
  const sent = requestRows.flatMap((row) => {
    const request = parseRequestPayload(row.payload);
    const answer = decided.get(row.recordId);
    return request === null
      ? []
      : [
          {
            ...request,
            recordId: row.recordId,
            status: row.status,
            reason: row.reason,
            decision: answer?.status ?? null,
            declineReason: answer?.reason ?? null,
            canAddPhoto: !isRefused(row.status),
          },
        ];
  });
  const sentIds = new Set(sent.map((r) => r.recordId));
  const requests: RequestLine[] = [
    ...sent,
    ...mirroredRequests
      .filter((m) => !sentIds.has(m.id))
      .map((m) => ({ recordId: m.id, partyId: m.partyId, amountPaise: m.amountPaise, note: m.note, status: 'synced' as const, reason: null, decision: m.status, declineReason: m.reason, canAddPhoto: false })),
  ];
  return {
    parties: parties.map((p) => ({ ...p, balance: partyBalance(lines, p.id) })),
    lines,
    requests,
    waiting: lines.filter(isWaiting).length + parties.filter((p) => isWaitingStatus(p.status)).length + requests.filter((r) => isWaitingStatus(r.status)).length,
  };
}

/**
 * Queues the cancellation of one of this user's bills that the server holds. It repeats the site,
 * party, day and whole amount, as the server requires, so the account nets out.
 */
export async function reverseBill(db: DeviceDb, userId: string, siteId: string, billRecordId: string, now: Date = new Date()): Promise<string> {
  const { lines } = await loadSiteParties(db, userId, siteId);
  const target = lines.find((l) => l.recordId === billRecordId.toLowerCase());
  if (!target || (!target.canCancel && !target.cancelled)) throw new PartyError('bill_not_found');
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
