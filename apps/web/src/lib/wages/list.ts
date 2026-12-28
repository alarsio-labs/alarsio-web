import { matchesText } from "@/lib/app/search";
import type { ListFilters } from "@/lib/list/state";
import type { Period } from "./read";

// The wage periods list: filters and sort, shared by the page and its Excel file.

export const PERIOD_SORTS = ["range", "type", "status"] as const;

export const periodSortValues = {
  range: (p: Period) => p.start_date,
  type: (p: Period) => p.period_type,
  status: (p: Period) => p.status
};

/** Periods that share at least one day with the date range, and match the search words. */
export function filterPeriods(periods: readonly Period[], filters: ListFilters, words: (p: Period) => string): Period[] {
  return periods.filter(
    (p) => (!filters.from || p.end_date >= filters.from) && (!filters.to || p.start_date <= filters.to) && matchesText(filters.q, words(p))
  );
}
