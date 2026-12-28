// Narrowing for the material_requests rows PostgREST returns as unknown JSON, and what
// review_material_request answers. The database is the boundary (ADR-063).

import type { MessageCode } from "@/lib/messages";

export type RequestStatus = "pending" | "approved" | "sent" | "rejected";
/** What the office counts: waiting for a decision, waiting for the material, or finished. */
export type RequestStage = "requested" | "pending" | "done";

export const REQUEST_SELECT =
  "id, site_id, material_id, quantity, note, needed_by, status, requested_at, reason, material_request_receipts(id), material_request_photos(storage_path)";

export type RequestRow = {
  id: string;
  site_id: string;
  material_id: string;
  quantity: number;
  note: string | null;
  needed_by: string | null;
  status: RequestStatus;
  requested_at: string;
  reason: string | null;
  /** A receipt is linked to it (#476). */
  received: boolean;
  /** Where its photo is in the material-request-photos bucket. */
  photo: string | null;
};

export function requestStage(r: Pick<RequestRow, "status" | "received">): RequestStage {
  if (r.received || r.status === "rejected") return "done";
  return r.status === "pending" ? "requested" : "pending";
}

export function requestState(r: Pick<RequestRow, "status" | "received">): RequestStatus | "received" {
  return r.received ? "received" : r.status;
}

// PostgREST sends a one-to-one link as an object and a one-to-many link as a list.
function photoPath(v: unknown): string | null {
  const one = Array.isArray(v) ? v[0] : v;
  const path = typeof one === "object" && one !== null ? (one as Record<string, unknown>).storage_path : null;
  return typeof path === "string" ? path : null;
}

const isStatus = (v: unknown): v is RequestStatus => v === "pending" || v === "approved" || v === "sent" || v === "rejected";
const strOrNull = (v: unknown): v is string | null => v === null || typeof v === "string";

export function toRequestRow(v: unknown): RequestRow | null {
  if (typeof v !== "object" || v === null) return null;
  const r = v as Record<string, unknown>;
  const quantity = typeof r.quantity === "string" ? Number(r.quantity) : r.quantity;
  if (typeof r.id !== "string" || typeof r.material_id !== "string" || typeof r.requested_at !== "string" || typeof r.site_id !== "string") return null;
  if (typeof quantity !== "number" || !Number.isFinite(quantity) || !isStatus(r.status)) return null;
  const neededBy = r.needed_by ?? null;
  if (!strOrNull(r.note) || !strOrNull(r.reason) || !strOrNull(neededBy)) return null;
  return {
    id: r.id,
    site_id: r.site_id,
    material_id: r.material_id,
    quantity,
    note: r.note,
    needed_by: neededBy,
    status: r.status,
    requested_at: r.requested_at,
    reason: r.reason,
    received: Array.isArray(r.material_request_receipts) && r.material_request_receipts.length > 0,
    photo: photoPath(r.material_request_photos)
  };
}

/** What review_material_request answers, as fixed codes: not allowed, no reason given, already decided, module off. */
export function requestErrorCode(sqlstate: string | undefined): MessageCode {
  if (sqlstate === "42501") return "request_forbidden";
  if (sqlstate === "22023") return "request_reason";
  if (sqlstate === "55000") return "request_final";
  if (sqlstate === "PS411") return "module_off";
  return "generic";
}
