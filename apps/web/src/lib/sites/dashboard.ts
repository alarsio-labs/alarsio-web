import { bookBalance, type BookRow } from "../cash/statement";
import { dprSites, type DprSite } from "../overview/dpr";
import { isOverviewSiteRow, strictRows } from "../overview/rows";
import { isWorkProgressRow } from "../work/rows";

// The numbers of one site's dashboard (#469). Each takes a read of a published view and gives null
// when it failed or holds a row that cannot be read, so the page never shows a false zero.

type Read = { data: unknown; error: unknown };

const rowsOf = <T,>(res: Read, guard: (v: unknown) => v is T): T[] | null => (res.error ? null : strictRows(res.data, guard));

const has = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const count = (v: unknown) => typeof v === "number" && Number.isSafeInteger(v);

const isEntry = (v: unknown): v is { status: string } => has(v) && typeof v.status === "string";
/** `marked` 0 means attendance is not marked yet, which is not the same as nobody present. */
export function presentToday(res: Read): { present: number; marked: number } | null {
  const rows = rowsOf(res, isEntry);
  if (!rows) return null;
  return { present: rows.filter((r) => r.status === "present" || r.status === "half_day").length, marked: rows.length };
}

const isBookRow = (v: unknown): v is BookRow => has(v) && count(v.in_paise) && count(v.out_paise) && count(v.advances_paise);
export function cashBalance(res: Read): number | null {
  const rows = rowsOf(res, isBookRow);
  return rows && bookBalance(rows);
}

export type Used = { material_id: string; name: string; unit: string; quantity: number };
const isUsed = (v: unknown): v is Used =>
  has(v) && typeof v.material_id === "string" && typeof v.name === "string" && typeof v.unit === "string" && typeof v.quantity === "number";
export const usedToday = (res: Read): Used[] | null => rowsOf(res, isUsed);

const isCount = (v: unknown): v is { requests: number } => has(v) && count(v.requests);
export function requestCount(res: Read): number | null {
  const rows = rowsOf(res, isCount);
  return rows && rows.reduce((n, r) => n + r.requests, 0);
}

export type DprState = "submitted" | "reviewed" | "rejected" | "missing" | "none";

const isReport = (v: unknown): v is { status: "submitted" | "reviewed" | "rejected" } =>
  has(v) && (v.status === "submitted" || v.status === "reviewed" || v.status === "rejected");

/** Today's report and the open work. A site owes a report only when it has started work (#437). */
export function dprToday(site: unknown, reportRes: Read, workRes: Read): { state: DprState; items: DprSite["items"] } | null {
  const reports = rowsOf(reportRes, isReport);
  const work = rowsOf(workRes, isWorkProgressRow);
  if (!reports || !work || !isOverviewSiteRow(site)) return null;
  const report = reports[0];
  const owed = dprSites([site], work, new Set(report ? [site.id] : []))[0];
  return { state: report?.status ?? (owed ? "missing" : "none"), items: owed?.items ?? [] };
}
