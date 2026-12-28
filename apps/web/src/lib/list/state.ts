// The state of a list page: filters, sort and page. All of it lives in the URL, so a link
// keeps it. Pure functions, shared by the pages, their Excel routes and the tests.

import { searchTerm } from "@/lib/app/search";
import { UUID } from "@/lib/uuid";

export type Params = Record<string, string | string[] | undefined>;
export type ListFilters = { from: string; to: string; person: string; q: string };
export type SortDir = "asc" | "desc";
export type SortState = { key: string; dir: SortDir };

export const PAGE_SIZE = 25;

const text = (v: Params[string]) => (typeof v === "string" ? v : "");

/** A real calendar day written YYYY-MM-DD, or "". */
export function dayParam(raw: unknown): string {
  if (typeof raw !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return "";
  const at = new Date(`${raw}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === raw ? raw : "";
}

export function readFilters(params: Params): ListFilters {
  const person = text(params.person);
  return {
    from: dayParam(params.from),
    to: dayParam(params.to),
    person: UUID.test(person) ? person : "",
    q: searchTerm(params.q)
  };
}

/** `prefix` keeps the sort and page of a second table on the same page apart. */
export function readSort(params: Params, keys: readonly string[], fallback: SortState, prefix = ""): SortState {
  const key = text(params[`${prefix}sort`]);
  if (!keys.includes(key)) return fallback;
  return { key, dir: params[`${prefix}dir`] === "desc" ? "desc" : "asc" };
}

export function readPage(params: Params, prefix = ""): number {
  const n = Number(text(params[`${prefix}page`]));
  return Number.isInteger(n) && n > 0 ? n : 1;
}

/** Sorted copy. Rows that tie keep the order they came in. */
export function sortRows<T>(rows: readonly T[], sort: SortState, values: Record<string, (row: T) => string | number>): T[] {
  const value = values[sort.key];
  if (!value) return [...rows];
  const sign = sort.dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = value(a);
    const y = value(b);
    return sign * (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y)));
  });
}

/** Which rows a page shows. A page past the end shows the last one. */
export function pageSlice(total: number, page: number, size = PAGE_SIZE) {
  const pages = Math.max(1, Math.ceil(total / size));
  const at = Math.min(Math.max(page, 1), pages);
  return { page: at, pages, start: (at - 1) * size, end: at * size };
}

/** `path` with the current query and `changes` applied; null or "" removes a key. */
export function hrefWith(path: string, params: Params, changes: Record<string, string | null> = {}): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    // A one-off message from a form action is not part of the list's state.
    if (typeof value === "string" && value !== "" && key !== "saved" && key !== "error") query.set(key, value);
  }
  for (const [key, value] of Object.entries(changes)) {
    if (value === null || value === "") query.delete(key);
    else query.set(key, value);
  }
  const out = query.toString();
  return out ? `${path}?${out}` : path;
}
