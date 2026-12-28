// A material request as the phone holds it, and the payload sync_material_requests accepts.
// Owner: Materials (Nikhil). ADR-063. Server side: 20261129120000_material_requests.sql.
//
// The quantity is integer thousandths, as in a movement. A request asks for stock to be
// bought: it moves nothing, so there is no kind and no date, and it is never negative.

import { MovementError, parseQuantity, REASON_MAX } from './movement';

export interface MaterialRequest {
  materialId: string;
  /** Thousandths of the unit, above zero. */
  quantityMilli: number;
  note: string | null;
  /** "YYYY-MM-DD", or null when no day was chosen. */
  neededBy: string | null;
}

export interface RequestInput {
  materialId: string;
  quantity: string;
  note: string;
  neededBy?: string | null;
}

/** Validates what the supervisor typed. Throws MovementError for anything the server would refuse. */
export function buildRequest(input: RequestInput): MaterialRequest {
  const quantity = parseQuantity(input.quantity, 'receipt');
  if (!quantity.ok) throw new MovementError(quantity.code);
  const note = input.note.trim() === '' ? null : input.note.trim();
  if (note !== null && [...note].length > REASON_MAX) throw new MovementError('note_too_long');
  return { materialId: input.materialId, quantityMilli: quantity.milli, note, neededBy: input.neededBy || null };
}

export type RequestPayload = { material_id: string; quantity: number; note?: string; needed_by?: string };

/** What sync_material_requests reads. */
export function buildRequestPayload(request: MaterialRequest): RequestPayload {
  const payload: RequestPayload = { material_id: request.materialId, quantity: request.quantityMilli / 1000 };
  if (request.note !== null) payload.note = request.note;
  if (request.neededBy !== null) payload.needed_by = request.neededBy;
  return payload;
}

/** The request an outbox payload holds, or null when it is not one. Never guesses. */
export function parseRequestPayload(payload: Record<string, unknown>): MaterialRequest | null {
  const { material_id: materialId, quantity, note, needed_by: neededBy } = payload;
  if (neededBy !== undefined && typeof neededBy !== 'string') return null;
  if (typeof materialId !== 'string' || materialId === '') return null;
  if (typeof quantity !== 'number') return null;
  if (note !== undefined && typeof note !== 'string') return null;
  const parsed = parseQuantity(String(quantity), 'receipt');
  if (!parsed.ok) return null;
  return { materialId, quantityMilli: parsed.milli, note: note === undefined || note.trim() === '' ? null : note.trim(), neededBy: neededBy ?? null };
}
