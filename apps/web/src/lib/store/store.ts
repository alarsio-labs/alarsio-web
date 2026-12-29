// Store: tools and machinery (ADR-092, #479). Reads what a manager typed, and what the views return.

export type StockRow = { item_id: string; site_id: string; name: string; min_quantity: number; in_stock: number; out_quantity: number; low: boolean };
export type OutRow = { issue_id: string; site_id: string; item_name: string; holder_name: string; issued_on: string; due_on: string | null; out_quantity: number };

export const STOCK_SELECT = "item_id, site_id, name, min_quantity, in_stock, out_quantity, low";
export const OUT_SELECT = "issue_id, site_id, item_name, holder_name, issued_on, due_on, out_quantity";

/** A whole number typed into a form, inside the range; null for anything else. */
export function wholeNumber(v: unknown, min: number, max = 100000): number | null {
  if (typeof v !== "string" || !/^-?\d{1,6}$/.test(v.trim())) return null;
  const n = Number(v.trim());
  return n >= min && n <= max ? n : null;
}

export function itemName(v: unknown): string | null {
  const name = typeof v === "string" ? v.trim() : "";
  return name.length >= 1 && name.length <= 80 ? name : null;
}

export const isOverdue = (row: Pick<OutRow, "due_on">, today: string): boolean => row.due_on !== null && row.due_on < today;

/** Overdue first, oldest due date first; then the rest, oldest issue first. */
export function sortOut(rows: readonly OutRow[], today: string): OutRow[] {
  const rank = (r: OutRow) => (isOverdue(r, today) ? `0${r.due_on}` : `1${r.issued_on}`);
  return [...rows].sort((a, b) => rank(a).localeCompare(rank(b)));
}

export function storeErrorCode(sqlstate: string | undefined) {
  if (sqlstate === "42501") return "store_forbidden" as const;
  if (sqlstate === "PS411") return "store_off" as const;
  if (sqlstate === "23505") return "store_duplicate" as const;
  if (sqlstate === "22023" || sqlstate === "23514") return "store_input" as const;
  return "generic" as const;
}
