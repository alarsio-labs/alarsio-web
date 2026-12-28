import type { AppRole } from "@alarsio/types";
import { t, type Lang } from "@/lib/i18n";

// Which pages the dashboard links an organisation member to, by role. This only
// decides which links are drawn; every page checks the role again, and RLS decides
// what any request can read.

// The four sections match the phone's tabs (docs/DESIGN.md section 5).
export const SECTIONS = ["today", "sites", "reports", "more"] as const;
export type Section = (typeof SECTIONS)[number];
export type OrgLink = { label: string; path: string; note: string; section: Section };

// `id` picks the words in lib/i18n (link.<id> and link.<id>.note). `site: true` marks a page that also
// opens filtered to one site (?site=), so it is a tab on the site page.
const LINKS: { id: LinkId; path: string; section: Section; roles: AppRole[]; site?: true }[] = [
  { id: "overview", path: "/overview", section: "today", roles: ["owner", "project_manager"] },
  { id: "reports", path: "/reports", section: "reports", roles: ["owner", "project_manager", "supervisor"], site: true },
  { id: "attendance", path: "/attendance", section: "today", roles: ["owner", "project_manager"], site: true },
  { id: "edits", path: "/edits", section: "today", roles: ["owner"] },
  { id: "sites", path: "/sites", section: "sites", roles: ["owner", "project_manager"] },
  { id: "materials", path: "/materials", section: "sites", roles: ["owner", "project_manager"], site: true },
  { id: "workers", path: "/workers", section: "sites", roles: ["owner", "project_manager", "accountant"], site: true },
  { id: "wages", path: "/wages", section: "reports", roles: ["owner", "accountant"], site: true },
  { id: "advances", path: "/advances", section: "reports", roles: ["owner", "accountant", "supervisor"] },
  { id: "payments", path: "/payments", section: "reports", roles: ["owner", "accountant"] },
  { id: "team", path: "/team", section: "more", roles: ["owner"] },
  { id: "settings", path: "/settings", section: "more", roles: ["owner"] },
  // #135: owners could not find the export page (smoke test S15).
  { id: "export", path: "/export", section: "reports", roles: ["owner"] }
];
type LinkId = "overview" | "reports" | "attendance" | "edits" | "sites" | "materials" | "workers" | "wages" | "advances" | "payments" | "team" | "settings" | "export";

function linksFor(role: AppRole, query: string, lang: Lang, only?: (l: (typeof LINKS)[number]) => boolean): OrgLink[] {
  return LINKS.filter((l) => l.roles.includes(role) && (only?.(l) ?? true)).map(({ id, path, section }) => ({
    label: t(lang, `link.${id}`),
    note: t(lang, `link.${id}.note`),
    section,
    path: `${path}?${query}`
  }));
}

export function orgLinks(role: AppRole, orgId: string, lang: Lang = "en"): OrgLink[] {
  return linksFor(role, `org=${encodeURIComponent(orgId)}`, lang);
}

/**
 * The pages a role can open filtered to one site: the tabs on that site's page. A site that is
 * not approved takes no records (ADR-062), so it has no tabs to invite anyone to work on it.
 */
export function siteLinks(role: AppRole, orgId: string, siteId: string, approved = true, lang: Lang = "en"): OrgLink[] {
  if (!approved) return [];
  return linksFor(role, `org=${encodeURIComponent(orgId)}&site=${encodeURIComponent(siteId)}`, lang, (l) => l.site === true);
}

/** The sections a role has pages in, in tab order, each with the pages it holds. */
export function groupBySection(links: readonly OrgLink[]): { section: Section; links: OrgLink[] }[] {
  return SECTIONS.map((section) => ({ section, links: links.filter((l) => l.section === section) })).filter((g) => g.links.length > 0);
}
