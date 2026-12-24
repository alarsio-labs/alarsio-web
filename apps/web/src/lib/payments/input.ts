import type { MessageCode } from "../messages";
import { cleanDay } from "../advances/input";

// Checks what the office typed, to say what is wrong before the database does.
// review_payment_request holds every one of these rules.

const MAX_REASON = 1000;

export type PaidInput = { paidOn: string; source: "office" | "site" };
type Fail = { ok: false; code: MessageCode };

export function cleanPaid(raw: { paidOn: unknown; source: unknown }, now: Date = new Date()): { ok: true; value: PaidInput } | Fail {
  const paidOn = cleanDay(raw.paidOn, now);
  if (paidOn === null) return { ok: false, code: "payment_date" };
  if (raw.source !== "office" && raw.source !== "site") return { ok: false, code: "payment_source" };
  return { ok: true, value: { paidOn, source: raw.source } };
}

export function cleanReason(raw: unknown): { ok: true; value: string } | Fail {
  const reason = typeof raw === "string" ? raw.trim() : "";
  // Characters, not UTF-16 units: the database counts char_length.
  const length = Array.from(reason).length;
  return length >= 1 && length <= MAX_REASON ? { ok: true, value: reason } : { ok: false, code: "payment_reason" };
}

/** Only the answers a person can act on. Anything else is the generic message. */
export function paymentErrorCode(sqlstate: string | undefined): MessageCode {
  if (sqlstate === "42501") return "payment_forbidden";
  if (sqlstate === "55000") return "payment_decided";
  if (sqlstate === "23514") return "payment_overpay";
  if (sqlstate === "22023") return "payment_date";
  if (sqlstate === "PS410") return "payment_backdated";
  return "generic";
}
