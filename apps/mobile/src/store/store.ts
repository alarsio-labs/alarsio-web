// Store issue and return as the phone holds them (ADR-092, #479), and the payload sync_store_movements
// accepts. Server side: 20270104090000_store.sql. Owner: Manish. Pure: no database, no React.

import i18n from '../i18n';

export type ReturnCondition = 'good' | 'damaged' | 'lost';
export const CONDITIONS: readonly ReturnCondition[] = ['good', 'damaged', 'lost'];

export interface StoreMovement {
  kind: 'issue' | 'return';
  itemId: string;
  quantity: number;
  occurredOn: string;
  /** Set on an issue: who took it, their roster id if they are on it, and the day it is due back. */
  holderName: string | null;
  workerId: string | null;
  dueOn: string | null;
  /** Set on a return. */
  issueId: string | null;
  condition: ReturnCondition | null;
}

export type StoreErrorCode = 'quantity_invalid' | 'name_missing' | 'due_before_issue' | 'more_than_out' | 'not_found';

export class StoreError extends Error {
  constructor(readonly code: StoreErrorCode) {
    super(code);
  }
}

export function storeErrorText(code: StoreErrorCode): string {
  return i18n.t(`siteStore.error.${code}`);
}

/** Whole items, at least one. */
export function parseCount(text: string): number {
  if (!/^\d{1,6}$/.test(text.trim()) || Number(text) < 1 || Number(text) > 100000) throw new StoreError('quantity_invalid');
  return Number(text);
}

export function buildIssue(draft: { itemId: string; quantity: string; holderName: string; workerId: string | null; dueOn: string | null; occurredOn: string }): StoreMovement {
  const quantity = parseCount(draft.quantity);
  const holderName = draft.holderName.trim().slice(0, 120).trim();
  if (holderName === '') throw new StoreError('name_missing');
  if (draft.dueOn !== null && draft.dueOn < draft.occurredOn) throw new StoreError('due_before_issue');
  return { kind: 'issue', itemId: draft.itemId, quantity, occurredOn: draft.occurredOn, holderName, workerId: draft.workerId, dueOn: draft.dueOn, issueId: null, condition: null };
}

export function buildReturn(draft: { itemId: string; issueId: string; quantity: string; condition: ReturnCondition; occurredOn: string }, out: number): StoreMovement {
  const quantity = parseCount(draft.quantity);
  if (quantity > out) throw new StoreError('more_than_out');
  return { kind: 'return', itemId: draft.itemId, quantity, occurredOn: draft.occurredOn, holderName: null, workerId: null, dueOn: null, issueId: draft.issueId, condition: draft.condition };
}

/** `site_id` is not read by the server's handler: it lets the sync panel open the right site. */
export function buildStorePayload(siteId: string, m: StoreMovement): Record<string, unknown> {
  return {
    site_id: siteId,
    item_id: m.itemId,
    kind: m.kind,
    quantity: m.quantity,
    occurred_on: m.occurredOn,
    holder_name: m.holderName,
    worker_id: m.workerId,
    due_on: m.dueOn,
    issue_id: m.issueId,
    condition: m.condition,
    note: null,
  };
}

export function parseStorePayload(p: Record<string, unknown>): StoreMovement | null {
  const text = (v: unknown) => (typeof v === 'string' ? v : null);
  const { kind, item_id, quantity, occurred_on } = p;
  if ((kind !== 'issue' && kind !== 'return') || typeof item_id !== 'string' || typeof quantity !== 'number' || typeof occurred_on !== 'string') return null;
  return {
    kind,
    itemId: item_id,
    quantity,
    occurredOn: occurred_on,
    holderName: text(p.holder_name),
    workerId: text(p.worker_id),
    dueOn: text(p.due_on),
    issueId: text(p.issue_id),
    condition: CONDITIONS.find((c) => c === p.condition) ?? null,
  };
}
