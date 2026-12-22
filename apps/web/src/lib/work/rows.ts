// DPR work items (ADR-086). Progress comes from the published view site_work_progress, which
// works out "behind" and the daily quantity needed on the India date, so no screen repeats that.
export type WorkProgressRow = {
  id: string;
  site_id: string;
  name: string;
  unit: string;
  target_quantity: number;
  start_date: string;
  end_date: string;
  closed: boolean;
  done_quantity: number;
  /** Null when the end date has passed with work left. */
  daily_quantity_needed: number | null;
  behind: boolean;
};

export const WORK_COLUMNS =
  "id, site_id, name, unit, target_quantity, start_date, end_date, closed, done_quantity, daily_quantity_needed, behind";

export function isWorkProgressRow(v: unknown): v is WorkProgressRow {
  if (typeof v !== "object" || v === null) return false;
  const r = v as Record<string, unknown>;
  return (
    ["id", "site_id", "name", "unit", "start_date", "end_date"].every((k) => typeof r[k] === "string") &&
    typeof r.target_quantity === "number" && typeof r.done_quantity === "number" &&
    (r.daily_quantity_needed === null || typeof r.daily_quantity_needed === "number") &&
    typeof r.closed === "boolean" && typeof r.behind === "boolean"
  );
}

/** Rounded down, so 99.6% never reads as finished. */
export const percentDone = (done: number, target: number): number =>
  Math.floor((Math.round(done * 1000) * 100) / Math.round(target * 1000));

/** A report's work_quantities column: item id to the quantity done that day. */
export function quantitiesOf(value: unknown): Record<string, number> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter((e): e is [string, number] => typeof e[1] === "number"));
}
