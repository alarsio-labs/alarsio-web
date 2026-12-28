// Narrowing for the rows PostgREST returns as unknown JSON. The database is the boundary;
// this only makes the page's types honest.

type Rec = Record<string, unknown>;
const rec = (v: unknown): v is Rec => typeof v === "object" && v !== null;
const str = (v: unknown): v is string => typeof v === "string";
const strOrNull = (v: unknown): v is string | null => v === null || typeof v === "string";
const int = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v);

export const REQUEST_STATUSES = ["pending", "paid", "declined", "undone"] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export type PaymentRow = {
  id: string;
  site_id: string;
  party_id: string;
  amount_paise: number;
  note: string | null;
  status: RequestStatus;
  requested_at: string;
  reviewed_at: string | null;
  reason: string | null;
  requested_by?: string | null;
};
export type PartyRow = { id: string; name: string };

const isStatus = (v: unknown): v is RequestStatus => (REQUEST_STATUSES as readonly unknown[]).includes(v);

export const isPaymentRow = (v: unknown): v is PaymentRow =>
  rec(v) && str(v.id) && str(v.site_id) && str(v.party_id) && int(v.amount_paise) && strOrNull(v.note) &&
  isStatus(v.status) && str(v.requested_at) && strOrNull(v.reviewed_at) && strOrNull(v.reason);

export const isPartyRow = (v: unknown): v is PartyRow => rec(v) && str(v.id) && str(v.name);
