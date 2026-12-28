import { UUID } from "../uuid";
import { matchesText } from "../app/search";

// The mark-attendance page's pure rules (#473): which workers were on the site that
// day, and which of them a filter and a search leave on screen.

export const MARK_FILTERS = ["all", "not_marked", "present", "leave"] as const;
export type MarkFilter = (typeof MARK_FILTERS)[number];

export const MARK_STATUSES = ["present", "half_day", "absent", "leave"] as const;
export type MarkStatus = (typeof MARK_STATUSES)[number];

export type MarkRow = {
  workerId: string;
  name: string;
  code: string;
  fatherName: string | null;
  contractorName: string | null;
  status: MarkStatus | null;
  overtimeHours: number;
};

export function parseMarkFilter(raw: unknown): MarkFilter {
  return MARK_FILTERS.find((f) => f === raw) ?? "all";
}

/** A real calendar date no later than `today`, else `today`. */
export function parseMarkDate(raw: unknown, today: string): string {
  if (typeof raw !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(raw) || raw > today) return today;
  const ms = Date.parse(`${raw}T00:00:00Z`);
  return !Number.isNaN(ms) && new Date(ms).toISOString().slice(0, 10) === raw ? raw : today;
}

export function shiftDate(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

export function filterMarkRows(rows: MarkRow[], filter: MarkFilter, q: string): MarkRow[] {
  return rows.filter(
    (r) =>
      (filter === "all" ||
        (filter === "not_marked" && r.status === null) ||
        (filter === "present" && (r.status === "present" || r.status === "half_day")) ||
        (filter === "leave" && r.status === "leave")) &&
      matchesText(q, r.name, r.code, r.fatherName)
  );
}

export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
