// A party (a supplier the business owes) and its bills, as the phone holds them, and the payloads
// sync_parties and sync_party_entries accept. Owner: Offline Sync (Nikhil). ADR-085. Server side:
// 20261223100000_party_ledger.sql.
//
// Money is whole paise in an integer. Nothing here touches the database or the clock: callers
// pass the day in. A balance is never stored; it is worked out from the lines each time.

import { AMOUNT_MAX_PAISE, NOTE_MAX, cleanNote, isCalendarDay, parseAmount, type AmountErrorCode } from '../advances/advance';
import i18n from '../i18n';
import type { OutboxStatus } from '../sync/entities';

const t = i18n.t.bind(i18n);

export const PARTY_NAME_MAX = 100;

export type PartyErrorCode =
  | AmountErrorCode
  | 'name_required'
  | 'name_too_long'
  | 'name_taken'
  | 'party_required'
  | 'note_too_long'
  | 'date_invalid'
  | 'date_future'
  | 'bill_not_found'
  | 'already_cancelled'
  | 'more_than_owed';

/** One fixed sentence per code, so a raw error never reaches the screen. */
export function partyErrorText(code: PartyErrorCode): string {
  return t(`siteParties.error.${code}`, { max: NOTE_MAX, nameMax: PARTY_NAME_MAX });
}

export class PartyError extends Error {
  constructor(readonly code: PartyErrorCode) {
    super(code);
    this.name = 'PartyError';
  }
}

/** The name a party is saved under: trimmed, 1 to 100 characters (counted as the database counts them). */
export function cleanPartyName(text: string): string {
  const name = text.trim();
  if (name === '') throw new PartyError('name_required');
  if ([...name].length > PARTY_NAME_MAX) throw new PartyError('name_too_long');
  return name;
}

/** The server keeps one party per name in an organisation, whatever the letter case. */
export const sameName = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

export interface BillInput {
  partyId: string;
  amount: string;
  note: string;
  entryDate: string;
}

export interface Bill {
  partyId: string;
  /** An Asia/Kolkata calendar day, YYYY-MM-DD. */
  entryDate: string;
  amountPaise: number;
  note: string | null;
}

/** Validates one bill. `today` is the Asia/Kolkata day on the phone (ADR-021 D10). */
export function buildBill(input: BillInput, today: string): Bill {
  if (input.partyId === '') throw new PartyError('party_required');
  const amount = parseAmount(input.amount);
  if (!amount.ok) throw new PartyError(amount.code);
  if (!isCalendarDay(input.entryDate)) throw new PartyError('date_invalid');
  if (input.entryDate > today) throw new PartyError('date_future');
  const note = cleanNote(input.note);
  if (note !== null && [...note].length > NOTE_MAX) throw new PartyError('note_too_long');
  return { partyId: input.partyId, entryDate: input.entryDate, amountPaise: amount.paise, note };
}

export interface StoredBill extends Bill {
  siteId: string;
  /** The bill this record cancels. Null for a bill. */
  reversesId: string | null;
}

export type PartyPayload = { site_id: string; name: string };

export type BillPayload = {
  site_id: string;
  party_id: string;
  entry_date: string;
  amount_paise: number;
  note: string | null;
  reverses_id: string | null;
};

/** What sync_parties reads. The site only says where the person was standing, for the permission check. */
export const buildPartyPayload = (siteId: string, name: string): PartyPayload => ({ site_id: siteId, name });

/** What sync_party_entries reads. */
export function buildBillPayload(bill: StoredBill): BillPayload {
  return {
    site_id: bill.siteId,
    party_id: bill.partyId,
    entry_date: bill.entryDate,
    amount_paise: bill.amountPaise,
    note: bill.note,
    reverses_id: bill.reversesId,
  };
}

const isId = (value: unknown): value is string => typeof value === 'string' && value !== '';

/** The name an outbox party payload holds, or null when it is not one. */
export const parsePartyPayload = (payload: Record<string, unknown>): string | null =>
  typeof payload.name === 'string' && payload.name.trim() !== '' ? payload.name : null;

/** The bill an outbox payload holds, or null when it is not one. Never guesses. */
export function parseBillPayload(payload: Record<string, unknown>): StoredBill | null {
  const { site_id: siteId, party_id: partyId, entry_date: entryDate, amount_paise: amountPaise, note, reverses_id: reversesId } = payload;
  if (!isId(siteId) || !isId(partyId)) return null;
  if (typeof entryDate !== 'string' || !isCalendarDay(entryDate)) return null;
  if (typeof amountPaise !== 'number' || !Number.isInteger(amountPaise)) return null;
  if (amountPaise <= 0 || amountPaise > AMOUNT_MAX_PAISE) return null;
  if (note !== null && note !== undefined && typeof note !== 'string') return null;
  if (reversesId !== null && reversesId !== undefined && !isId(reversesId)) return null;
  return { siteId, partyId, entryDate, amountPaise, note: note ?? null, reversesId: reversesId ?? null };
}

export interface RequestInput {
  partyId: string;
  amount: string;
  note: string;
}

export interface PaymentRequest {
  partyId: string;
  amountPaise: number;
  note: string | null;
}

/**
 * Validates one payment request. `owedPaise` is what the phone knows is owed to the party; the server
 * checks its own figure too, so this only says so early.
 */
export function buildRequest(input: RequestInput, owedPaise: number | null): PaymentRequest {
  if (input.partyId === '') throw new PartyError('party_required');
  const amount = parseAmount(input.amount);
  if (!amount.ok) throw new PartyError(amount.code);
  const note = cleanNote(input.note);
  if (note !== null && [...note].length > NOTE_MAX) throw new PartyError('note_too_long');
  // Null: the phone does not hold the bills (hidden amounts), so only the server can check.
  if (owedPaise !== null && amount.paise > owedPaise) throw new PartyError('more_than_owed');
  return { partyId: input.partyId, amountPaise: amount.paise, note };
}

export type RequestPayload = { site_id: string; party_id: string; amount_paise: number; note: string | null };

/** What sync_payment_requests reads. */
export const buildRequestPayload = (siteId: string, request: PaymentRequest): RequestPayload => ({
  site_id: siteId,
  party_id: request.partyId,
  amount_paise: request.amountPaise,
  note: request.note,
});

/** The request an outbox payload holds, or null when it is not one. Never guesses. */
export function parseRequestPayload(payload: Record<string, unknown>): PaymentRequest | null {
  const { party_id: partyId, amount_paise: amountPaise, note } = payload;
  if (!isId(partyId)) return null;
  if (typeof amountPaise !== 'number' || !Number.isInteger(amountPaise)) return null;
  if (amountPaise <= 0 || amountPaise > AMOUNT_MAX_PAISE) return null;
  if (note !== null && note !== undefined && typeof note !== 'string') return null;
  return { partyId, amountPaise, note: note ?? null };
}

/** The office's answer to a request, as the server holds it. */
export type Decision = 'pending' | 'paid' | 'declined' | 'undone';

/** One payment request at a site: how it was sent, and what the office has decided. */
export interface RequestLine extends PaymentRequest {
  recordId: string;
  /** Where sending stands. 'synced' once the server holds it. */
  status: OutboxStatus;
  reason: string | null;
  /** Null until the server holds the request and a pull has brought its answer. */
  decision: Decision | null;
  /** Why it was declined. */
  declineReason: string | null;
  /** Only this phone's own request, unless the server refused it. */
  canAddPhoto: boolean;
}

/** One row of a party's account at a site: a bill (money owed), a payment, or the cancellation of either. */
export interface BillLine {
  recordId: string;
  partyId: string;
  kind: 'bill' | 'payment';
  entryDate: string;
  amountPaise: number;
  note: string | null;
  /** The line this one cancels. */
  reversesId: string | null;
  status: OutboxStatus;
  reason: string | null;
  cancelled: boolean;
  /** Only a bill the server holds can be cancelled, once. */
  canCancel: boolean;
  /** Only this phone's own bill, not refused or cancelled. */
  canAddPhoto: boolean;
}

export interface PartyBalance {
  /** Bills, less cancelled bills. What the business owes for. */
  billedPaise: number;
  /** Payments, less cancelled payments. */
  paidPaise: number;
  /** Billed less paid. Below zero means the party was paid ahead. */
  owedPaise: number;
}

/** A record the server refused is not in the books. */
export const isRefused = (status: OutboxStatus) => status === 'rejected' || status === 'conflict';

const counts = (line: BillLine) => !isRefused(line.status);

/** Not yet confirmed by the server: it still counts in the balance, but is not final (ADR-009). */
export const isWaitingStatus = (status: OutboxStatus) => status === 'pending' || status === 'syncing' || status === 'failed';

export const isWaiting = (line: BillLine) => isWaitingStatus(line.status);

/** What one party is owed at a site, from the lines the phone holds. A cancellation takes its line back out. */
export function partyBalance(lines: readonly BillLine[], partyId: string): PartyBalance {
  let billedPaise = 0;
  let paidPaise = 0;
  for (const line of lines) {
    if (line.partyId !== partyId || !counts(line)) continue;
    const signed = line.reversesId === null ? line.amountPaise : -line.amountPaise;
    if (line.kind === 'bill') billedPaise += signed;
    else paidPaise += signed;
  }
  return { billedPaise, paidPaise, owedPaise: billedPaise - paidPaise };
}
