import { CASH_TYPES } from "../cash/statement";
import type { SiteRow } from "../reports/rows";
import { strictRows } from "./rows";

// The company dashboard's site balances and spend by head (#469), from cash_book_heads. The rule
// is the site cash statement's (lib/cash/statement.ts), so the numbers match each site's Cash page.

/** The API returns at most this many rows, so a full answer may have been cut. */
export const HEAD_LIMIT = 1000;

export type HeadRow = { site_id: string; source: "office" | "site"; head: string; paise: number };

export const isHeadRow = (v: unknown): v is HeadRow =>
  typeof v === "object" && v !== null &&
  "site_id" in v && typeof v.site_id === "string" &&
  "source" in v && (v.source === "office" || v.source === "site") &&
  "head" in v && typeof v.head === "string" &&
  "paise" in v && typeof v.paise === "number" && Number.isSafeInteger(v.paise);

export type SiteBalance = { siteId: string; siteName: string; credit: number; debit: number; net: number };
export type CompanyMoney = {
  sites: SiteBalance[];
  total: { credit: number; debit: number; net: number };
  heads: { head: string; paise: number }[];
};

const sum = (values: readonly number[]) => values.reduce((n, v) => n + v, 0);

/**
 * Null when the read failed, was cut or holds a row that cannot be read: the page then says so
 * instead of showing a total. Office money is both credit and debit, so it does not move the net.
 */
export function companyMoney(sites: readonly SiteRow[], res: { data: unknown; error: unknown }): CompanyMoney | null {
  const rows = res.error ? null : strictRows(res.data, isHeadRow);
  if (rows === null || rows.length >= HEAD_LIMIT) return null;

  const listed = new Set(sites.map((s) => s.id));
  const known = rows.filter((r) => listed.has(r.site_id));
  const balances = sites.flatMap((s) => {
    const own = known.filter((r) => r.site_id === s.id);
    if (own.length === 0) return [];
    const credit = sum(own.filter((r) => r.source === "office" || r.head === "received").map((r) => r.paise));
    const debit = sum(own.filter((r) => r.source === "office" || r.head !== "received").map((r) => r.paise));
    return [{ siteId: s.id, siteName: s.name, credit, debit, net: credit - debit }];
  });

  return {
    sites: balances,
    total: {
      credit: sum(balances.map((b) => b.credit)),
      debit: sum(balances.map((b) => b.debit)),
      net: sum(balances.map((b) => b.net))
    },
    // The cash types in their order, then the expense heads by name.
    heads: [...CASH_TYPES, ...[...new Set(known.map((r) => r.head))].filter((h) => !CASH_TYPES.some((t) => t === h)).sort()].filter((head) => head !== "received").flatMap((head) => {
      const paise = sum(known.filter((r) => r.head === head).map((r) => r.paise));
      return paise === 0 ? [] : [{ head, paise }];
    })
  };
}
