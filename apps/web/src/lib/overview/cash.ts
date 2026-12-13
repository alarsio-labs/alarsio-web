import type { SiteRow } from "../reports/rows";
import { previousDay } from "./params";

// Cash this week for the owner overview (ADR-083 T5), from the published view
// cash_book_days. Amounts are whole paise. "Spent" is cash out plus advances paid,
// each already net of reversals in the view.
export type CashDayRow = { site_id: string; in_paise: number; out_paise: number; advances_paise: number };

const paise = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v);

export const isCashDayRow = (v: unknown): v is CashDayRow =>
  typeof v === "object" && v !== null && "site_id" in v && typeof v.site_id === "string" &&
  "in_paise" in v && paise(v.in_paise) && "out_paise" in v && paise(v.out_paise) &&
  "advances_paise" in v && paise(v.advances_paise);

/** The first of the seven India days that end on `today` (YYYY-MM-DD). */
export function weekStart(today: string): string {
  let day = today;
  for (let i = 0; i < 6; i++) day = previousDay(day);
  return day;
}

export type CashSite = { siteId: string; siteName: string; receivedPaise: number; spentPaise: number };
export type CashWeek = { receivedPaise: number; spentPaise: number; sites: CashSite[] };

// Per site, most spent first, then by name. A site with no cash gives no row, and a
// row for a site not in the list is dropped, so the total matches the rows shown.
export function cashWeek(sites: readonly SiteRow[], rows: readonly CashDayRow[]): CashWeek {
  const out: CashSite[] = [];
  for (const s of sites) {
    const mine = rows.filter((r) => r.site_id === s.id);
    if (mine.length === 0) continue;
    out.push({
      siteId: s.id,
      siteName: s.name,
      receivedPaise: mine.reduce((n, r) => n + r.in_paise, 0),
      spentPaise: mine.reduce((n, r) => n + r.out_paise + r.advances_paise, 0)
    });
  }
  out.sort((a, b) => b.spentPaise - a.spentPaise || a.siteName.localeCompare(b.siteName) || a.siteId.localeCompare(b.siteId));
  return {
    receivedPaise: out.reduce((n, s) => n + s.receivedPaise, 0),
    spentPaise: out.reduce((n, s) => n + s.spentPaise, 0),
    sites: out
  };
}
