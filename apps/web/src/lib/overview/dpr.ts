import { percentDone, type WorkProgressRow } from "../work/rows";
import type { OverviewSiteRow } from "./rows";

export type DprSite = {
  siteId: string;
  siteName: string;
  filled: boolean;
  items: { id: string; name: string; percent: number; behind: boolean }[];
};

/**
 * The sites that owe a report today (#437): active, approved, with work that is open and started.
 * `items` must already be only open and started ones, and `filed` the sites with a report today
 * from daily_report_status, which leaves drafts out.
 */
export function dprSites(sites: readonly OverviewSiteRow[], items: readonly WorkProgressRow[], filed: ReadonlySet<string>): DprSite[] {
  return sites
    .filter((s) => s.status === "active" && s.approval_status === "approved")
    .map((s) => ({
      siteId: s.id,
      siteName: s.name,
      filled: filed.has(s.id),
      items: items
        .filter((i) => i.site_id === s.id)
        .map((i) => ({ id: i.id, name: i.name, percent: percentDone(i.done_quantity, i.target_quantity), behind: i.behind }))
    }))
    .filter((s) => s.items.length > 0);
}
