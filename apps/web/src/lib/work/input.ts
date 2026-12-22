import type { MessageCode } from "../messages";

// Checks what was typed, to say what is wrong before the database does. The table's
// CHECKs and RLS hold the rules.
export type WorkInput = { name: string; target_quantity: number; start_date: string; end_date: string };
type Result<T> = { ok: true; value: T } | { ok: false; code: MessageCode };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const AMOUNT = /^\d{1,9}(\.\d{1,3})?$/;

const text = (v: unknown, max: number): string | null => {
  const s = typeof v === "string" ? v.trim() : "";
  // Characters, not UTF-16 units: the database counts char_length.
  return s !== "" && Array.from(s).length <= max ? s : null;
};

const day = (v: unknown): string | null => {
  if (typeof v !== "string" || !DAY.test(v)) return null;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? v : null;
};

export function cleanWorkItem(raw: { name: unknown; target: unknown; start: unknown; end: unknown }): Result<WorkInput> {
  const name = text(raw.name, 120);
  if (name === null) return { ok: false, code: "work_name" };
  const target = typeof raw.target === "string" && AMOUNT.test(raw.target.trim()) ? Number(raw.target) : 0;
  if (target <= 0) return { ok: false, code: "work_target" };
  const start = day(raw.start);
  const end = day(raw.end);
  if (start === null || end === null || end < start) return { ok: false, code: "work_dates" };
  return { ok: true, value: { name, target_quantity: target, start_date: start, end_date: end } };
}

export function cleanUnit(raw: unknown): Result<string> {
  const unit = text(raw, 20);
  return unit === null ? { ok: false, code: "work_unit" } : { ok: true, value: unit };
}

export const workErrorCode = (sqlstate: string | undefined): MessageCode =>
  sqlstate === "42501" ? "work_forbidden" : "generic";
