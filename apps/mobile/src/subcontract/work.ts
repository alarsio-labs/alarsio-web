// A subcontractor's work entry as the phone holds it (ADR-092, #478), and the payload sync_work_entries
// accepts. Server side: 20270105090000_subcontractors.sql. Owner: Manish. Pure: no database, no React.

import i18n from '../i18n';

export interface WorkEntry {
  orderId: string;
  quantity: number;
  entryDate: string;
  note: string | null;
}

export type WorkErrorCode = 'quantity_invalid' | 'not_found';

export class WorkError extends Error {
  constructor(readonly code: WorkErrorCode) {
    super(code);
  }
}

export function workErrorText(code: WorkErrorCode): string {
  return i18n.t(`siteSubcontract.error.${code}`);
}

/** Above zero, at most 3 decimals. */
export function parseQuantity(text: string): number {
  const trimmed = text.trim();
  const n = Number(trimmed);
  if (!/^\d{1,7}(\.\d{1,3})?$/.test(trimmed) || n <= 0 || n > 1_000_000) throw new WorkError('quantity_invalid');
  return n;
}

export function buildWorkEntry(draft: { orderId: string; quantity: string; note: string; entryDate: string }): WorkEntry {
  const note = draft.note.trim().slice(0, 300).trim();
  return { orderId: draft.orderId, quantity: parseQuantity(draft.quantity), entryDate: draft.entryDate, note: note || null };
}

/** `site_id` is not read by the server's handler: it lets the sync panel open the right site. */
export function buildWorkPayload(siteId: string, e: WorkEntry): Record<string, unknown> {
  return { site_id: siteId, work_order_id: e.orderId, entry_date: e.entryDate, quantity: e.quantity, note: e.note };
}

export function parseWorkPayload(p: Record<string, unknown>): WorkEntry | null {
  const { work_order_id, entry_date, quantity, note } = p;
  if (typeof work_order_id !== 'string' || typeof entry_date !== 'string' || typeof quantity !== 'number') return null;
  return { orderId: work_order_id, quantity, entryDate: entry_date, note: typeof note === 'string' ? note : null };
}
