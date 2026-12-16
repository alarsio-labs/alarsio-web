import { toBalanceRow, type BalanceRow } from "../materials/stock";
import type { SiteRow } from "../reports/rows";

// Cement stock for the owner overview (ADR-083 T4). Material names are free text,
// so a material counts as cement when its name contains this word, any case.
export const CEMENT_WORD = "cement";

export type CementSite = { siteId: string; siteName: string; lines: BalanceRow[] };

// Every row, or null when the data is not a list or any row fails the guard, so the
// page reads it as a failed read and never as "no cement" (ADR-041 D8).
export function cementRows(data: unknown): BalanceRow[] | null {
  if (!Array.isArray(data)) return null;
  const rows = data.map(toBalanceRow);
  return rows.every((r): r is BalanceRow => r !== null) ? rows : null;
}

// Sites in name order, each with its cement lines in name order. A site with no
// cement material gives no row, and a row for a site not in the list is dropped.
export function cementBySite(sites: readonly SiteRow[], rows: readonly BalanceRow[]): CementSite[] {
  return sites
    .map((s) => ({
      siteId: s.id,
      siteName: s.name,
      lines: rows.filter((r) => r.site_id === s.id).sort((a, b) => a.name.localeCompare(b.name) || a.material_id.localeCompare(b.material_id))
    }))
    .filter((s) => s.lines.length > 0)
    .sort((a, b) => a.siteName.localeCompare(b.siteName) || a.siteId.localeCompare(b.siteId));
}
