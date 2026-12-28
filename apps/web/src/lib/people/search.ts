import { matchesText } from "@/lib/app/search";

// One search across people (#472). RLS decides which rows and sites are read; these helpers
// only match and join what came back.

export type SearchKind = "workers" | "contractors" | "parties";

/** Parties are money records, so only whoever may view wages (owner, accountant) searches them. */
export const searchKinds = (canWages: boolean): SearchKind[] => (canWages ? ["workers", "contractors", "parties"] : ["workers", "contractors"]);

export type SiteLink = { key: string; site_id: string };
export type SearchRow = { id: string; name: string; detail: string; siteIds: string[]; sites: string };

/** Each person with the names of their sites. A site the caller cannot see has no name and is left out. */
export function withSites(
  people: readonly { id: string; name: string; detail: string }[],
  links: readonly SiteLink[],
  siteName: ReadonlyMap<string, string>
): SearchRow[] {
  const byKey = new Map<string, Set<string>>();
  for (const link of links) {
    if (!siteName.has(link.site_id)) continue;
    byKey.set(link.key, (byKey.get(link.key) ?? new Set()).add(link.site_id));
  }
  return people.map((p) => {
    const siteIds = [...(byKey.get(p.id) ?? [])].sort((a, b) => siteName.get(a)!.localeCompare(siteName.get(b)!));
    return { ...p, siteIds, sites: siteIds.map((id) => siteName.get(id)!).join(", ") };
  });
}

/** The people whose name or other fields hold every word of `q`. */
export function matching<T>(q: string, people: readonly T[], fields: (person: T) => (string | null)[]): T[] {
  return people.filter((p) => matchesText(q, ...fields(p)));
}
