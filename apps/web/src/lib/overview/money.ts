import type { SiteRow } from "../reports/rows";

// The owner's money cards (ADR-085): payment requests waiting for an answer, from
// payment_request_status, and what is still owed to parties, from party_balances. Whole paise.
export type WaitingRow = { amount_paise: number };
export type BalanceRow = { site_id: string; balance_paise: number };

const paise = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v);

export const isWaitingRow = (v: unknown): v is WaitingRow =>
  typeof v === "object" && v !== null && "amount_paise" in v && paise(v.amount_paise);

export const isBalanceRow = (v: unknown): v is BalanceRow =>
  typeof v === "object" && v !== null && "site_id" in v && typeof v.site_id === "string" &&
  "balance_paise" in v && paise(v.balance_paise);

export function waitingTotal(rows: readonly WaitingRow[]): { count: number; totalPaise: number } {
  return { count: rows.length, totalPaise: rows.reduce((n, r) => n + r.amount_paise, 0) };
}

export type OwedSite = { siteId: string; siteName: string; owedPaise: number };

// One row per party and site. A party paid ahead (a balance below zero) is not set against what
// another party is owed, so only the amounts above zero count. A row for a site not in the list
// is dropped, so the total matches the rows shown. Most owed first, then by name.
export function owedBySite(sites: readonly SiteRow[], rows: readonly BalanceRow[]): { totalPaise: number; sites: OwedSite[] } {
  const out: OwedSite[] = [];
  for (const s of sites) {
    const owedPaise = rows.filter((r) => r.site_id === s.id && r.balance_paise > 0).reduce((n, r) => n + r.balance_paise, 0);
    if (owedPaise > 0) out.push({ siteId: s.id, siteName: s.name, owedPaise });
  }
  out.sort((a, b) => b.owedPaise - a.owedPaise || a.siteName.localeCompare(b.siteName) || a.siteId.localeCompare(b.siteId));
  return { totalPaise: out.reduce((n, s) => n + s.owedPaise, 0), sites: out };
}
