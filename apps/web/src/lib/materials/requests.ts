// Narrowing for the material_requests rows PostgREST returns as unknown JSON, and what
// review_material_request answers. The database is the boundary (ADR-063).

import type { MessageCode } from "@/lib/messages";

export type RequestStatus = "pending" | "approved" | "rejected";

export type RequestRow = {
  id: string;
  material_id: string;
  quantity: number;
  note: string | null;
  status: RequestStatus;
  requested_at: string;
  reason: string | null;
};

const isStatus = (v: unknown): v is RequestStatus => v === "pending" || v === "approved" || v === "rejected";
const strOrNull = (v: unknown): v is string | null => v === null || typeof v === "string";

export function toRequestRow(v: unknown): RequestRow | null {
  if (typeof v !== "object" || v === null) return null;
  const r = v as Record<string, unknown>;
  const quantity = typeof r.quantity === "string" ? Number(r.quantity) : r.quantity;
  if (typeof r.id !== "string" || typeof r.material_id !== "string" || typeof r.requested_at !== "string") return null;
  if (typeof quantity !== "number" || !Number.isFinite(quantity) || !isStatus(r.status)) return null;
  if (!strOrNull(r.note) || !strOrNull(r.reason)) return null;
  return {
    id: r.id,
    material_id: r.material_id,
    quantity,
    note: r.note,
    status: r.status,
    requested_at: r.requested_at,
    reason: r.reason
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
