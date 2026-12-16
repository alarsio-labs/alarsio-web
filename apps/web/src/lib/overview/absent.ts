import type { SiteRow } from "../reports/rows";
import type { AbsentRow, RosterNameRow } from "./rows";

export type AbsentSite = { siteId: string; siteName: string; names: string[] };

// Who a supervisor marked absent on the day, per site, by name (ADR-083 T3). Built
// from published views only. A worker never marked is not here, and a site with no
// absent mark gives no row. A worker missing from the roster shows as `fallback`.
export function absentBySite(
  sites: readonly SiteRow[],
  absent: readonly AbsentRow[],
  roster: readonly RosterNameRow[],
  fallback: string
): AbsentSite[] {
  const nameOf = new Map(roster.map((r) => [r.worker_id, r.name]));
  const workersBySite = new Map<string, Set<string>>();
  for (const a of absent) workersBySite.set(a.site_id, (workersBySite.get(a.site_id) ?? new Set()).add(a.worker_id));

  return sites
    .filter((s) => workersBySite.has(s.id))
    .map((s) => ({
      siteId: s.id,
      siteName: s.name,
      names: [...(workersBySite.get(s.id) ?? [])].map((id) => nameOf.get(id) ?? fallback).sort((a, b) => a.localeCompare(b))
    }))
    .sort((a, b) => a.siteName.localeCompare(b.siteName) || a.siteId.localeCompare(b.siteId));
}
