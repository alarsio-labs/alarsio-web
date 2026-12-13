import { t, tn, type Lang } from "@/lib/i18n";
import type { AttendanceState, BoardReport, BoardRow } from "./board";

export { eyebrowFor } from "@/lib/app/dates";

// What the Overview screen shows (docs/DESIGN.md section 4, "Owner/PM Overview"),
// built only from the board, which reads published views (ADR-041). No number here
// has a source of its own: each one is a sum over the board's rows.

export type OverviewStats = { activeSites: number; headcountReported: number; toApprove: number; lowStock: number };

/**
 * The four stat cards. "Headcount reported" sums the day's report headcounts: no
 * published view gives live presence for a day not yet approved, so the card says
 * where the number comes from. "To approve" is reports filed and waiting for review,
 * days awaiting review and pending corrections (as summarise()'s waitingForReview).
 */
export function overviewStats(rows: readonly BoardRow[]): OverviewStats {
  return {
    activeSites: rows.filter((r) => r.siteStatus === "active").length,
    headcountReported: rows.reduce((n, r) => n + (r.report?.headcount ?? 0), 0),
    toApprove: rows.reduce(
      (n, r) => n + (r.report?.status === "submitted" ? 1 : 0) + (r.attendance === "awaiting_review" ? 1 : 0) + r.pendingCorrections,
      0
    ),
    lowStock: rows.reduce((n, r) => n + r.lowStock, 0)
  };
}

/** A progress bar's numbers; `max` 0 means there is nothing to measure, so no bar. */
export type Ratio = { value: number; max: number };

export type OverviewStatDetails = {
  allSites: number;
  activeSites: Ratio;
  reportsFiled: Ratio;
  daysApproved: Ratio;
  lowStockSites: number;
};

/**
 * The footnotes and bars under the four stat cards, from the same board as the
 * numbers: nothing here is a trend or a target, only counts of what was loaded.
 * Filed and approved are counted over active sites, which is what a manager expects
 * each day; a paused or archived site has no report or attendance to wait for.
 */
export function overviewStatDetails(rows: readonly BoardRow[]): OverviewStatDetails {
  const active = rows.filter((r) => r.siteStatus === "active");
  return {
    allSites: rows.length,
    activeSites: { value: active.length, max: rows.length },
    reportsFiled: { value: active.filter((r) => r.report !== null).length, max: active.length },
    daysApproved: { value: active.filter((r) => r.attendance === "approved").length, max: active.length },
    lowStockSites: rows.filter((r) => r.lowStock > 0).length
  };
}

export const DAY_WORD: Record<AttendanceState, string> = {
  approved: "Approved",
  awaiting_review: "Needs approval",
  sent_back: "Sent back",
  not_recorded: "Not started"
};

export function reportStateWord(report: BoardReport | null): string {
  if (!report) return "Not filed";
  if (report.status === "rejected") return "Sent back";
  if (report.status === "reviewed") return "Reviewed";
  return "Filed";
}

export const reportWord = (row: BoardRow): string => reportStateWord(row.report);

/** The day before, as one short cell: "Filed · 12" or "Not filed". */
export function dayBeforeWord(row: BoardRow): string {
  const word = reportStateWord(row.previous);
  return row.previous?.headcount != null ? `${word} · ${row.previous.headcount}` : word;
}

const TIME = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true });

/** When a report was filed, in India time ("4:30 pm"), or a dash when it was not. */
export const filedAtTime = (iso: string | null): string => (iso === null ? "—" : TIME.format(new Date(iso)));

export type NeedsYouItem = { key: string; text: string; action: string; href: string; primary: boolean };

/**
 * "Needs you": one item per thing a manager can act on today, with its one action.
 * A report or day that was sent back waits on its author, and a report not filed
 * waits on the site, so neither is listed here; the table shows both.
 */
export function needsYou(rows: readonly BoardRow[], org: string, date: string, lang: Lang = "en"): NeedsYouItem[] {
  const q = encodeURIComponent(org);
  const out: NeedsYouItem[] = [];
  for (const r of rows) {
    const attendance = `/attendance?org=${q}&site=${encodeURIComponent(r.siteId)}&from=${date}&to=${date}&status=all`;
    if (r.attendance === "awaiting_review") {
      out.push({ key: `${r.siteId}:day`, text: t(lang, "ov.todo.day", { site: r.siteName }), action: t(lang, "common.approve"), href: attendance, primary: true });
    }
    if (r.pendingCorrections > 0) {
      out.push({ key: `${r.siteId}:corr`, text: tn(lang, "ov.todo.corr", r.pendingCorrections, { site: r.siteName }), action: t(lang, "common.review"), href: attendance, primary: true });
    }
    if (r.report && r.report.status === "submitted") {
      out.push({ key: `${r.siteId}:report`, text: t(lang, r.report.flagged ? "ov.todo.reportFlagged" : "ov.todo.report", { site: r.siteName }), action: t(lang, "common.review"), href: `/reports/${encodeURIComponent(r.report.id)}?org=${q}`, primary: true });
    } else if (r.report?.flagged && r.report.status !== "rejected") {
      out.push({ key: `${r.siteId}:flag`, text: t(lang, "ov.todo.flag", { site: r.siteName }), action: t(lang, "common.open"), href: `/reports/${encodeURIComponent(r.report.id)}?org=${q}`, primary: false });
    }
    if (r.geofenceFlags + r.visitsNotClosed > 0) {
      const parts = [r.geofenceFlags > 0 && tn(lang, "ov.part.geofence", r.geofenceFlags), r.visitsNotClosed > 0 && tn(lang, "ov.part.visit", r.visitsNotClosed)].filter(Boolean);
      out.push({ key: `${r.siteId}:visits`, text: t(lang, "ov.todo.visits", { site: r.siteName, parts: parts.join(", ") }), action: t(lang, "common.check"), href: attendance, primary: false });
    }
    if (r.lowStock > 0) {
      out.push({ key: `${r.siteId}:stock`, text: tn(lang, "ov.todo.stock", r.lowStock, { site: r.siteName }), action: t(lang, "common.open"), href: `/materials?org=${q}&site=${encodeURIComponent(r.siteId)}`, primary: false });
    }
  }
  return out;
}
