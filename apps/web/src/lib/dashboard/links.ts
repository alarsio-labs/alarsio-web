import type { AppRole } from "@alarsio/types";
import { t, type Lang } from "@/lib/i18n";

// Which pages the dashboard links an organisation member to, by role. This only
// decides which links are drawn; every page checks the role again, and RLS decides
// what any request can read.

// The four sections match the phone's tabs (docs/DESIGN.md section 5).
export const SECTIONS = ["today", "sites", "reports", "more"] as const;
export type Section = (typeof SECTIONS)[number];
/** One entry of the sidebar. `id` is the page, the same for the company and for any site. */
export type MenuLink = { id: LinkId | "requests" | "store" | "subcontractors" | "vehicles" | "tasks" | "invoices" | "site" | "account"; label: string; path: string };
export type OrgLink = MenuLink & { note: string; section: Section };

// `id` picks the words in lib/i18n (link.<id> and link.<id>.note).
const LINKS: { id: LinkId; path: string; section: Section; roles: AppRole[] }[] = [
  { id: "overview", path: "/overview", section: "today", roles: ["owner", "project_manager"] },
  { id: "reports", path: "/reports", section: "reports", roles: ["owner", "project_manager", "supervisor"] },
  { id: "attendance", path: "/attendance", section: "today", roles: ["owner", "project_manager"] },
  { id: "edits", path: "/edits", section: "today", roles: ["owner"] },
  { id: "sites", path: "/sites", section: "sites", roles: ["owner", "project_manager"] },
  { id: "materials", path: "/materials", section: "sites", roles: ["owner", "project_manager"] },
  { id: "workers", path: "/workers", section: "sites", roles: ["owner", "project_manager", "accountant"] },
  { id: "search", path: "/search", section: "sites", roles: ["owner", "project_manager", "accountant"] },
  { id: "wages", path: "/wages", section: "reports", roles: ["owner", "accountant"] },
  { id: "advances", path: "/advances", section: "reports", roles: ["owner", "accountant", "supervisor"] },
  { id: "cash", path: "/cash", section: "reports", roles: ["owner", "accountant", "supervisor"] },
  { id: "payments", path: "/payments", section: "reports", roles: ["owner", "accountant"] },
  { id: "parties", path: "/parties", section: "reports", roles: ["owner", "accountant"] },
  { id: "team", path: "/team", section: "more", roles: ["owner"] },
  { id: "settings", path: "/settings", section: "more", roles: ["owner"] },
  // #135: owners could not find the export page (smoke test S15).
  { id: "export", path: "/export", section: "reports", roles: ["owner"] }
];
type LinkId = "overview" | "reports" | "attendance" | "edits" | "sites" | "materials" | "workers" | "search" | "wages" | "advances" | "cash" | "payments" | "parties" | "team" | "settings" | "export";

function linksFor(role: AppRole, query: string, lang: Lang): OrgLink[] {
  return LINKS.filter((l) => l.roles.includes(role)).map(({ id, path, section }) => ({
    id,
    label: t(lang, `link.${id}`),
    note: t(lang, `link.${id}.note`),
    section,
    path: `${path}?${query}`
  }));
}

export function orgLinks(role: AppRole, orgId: string, lang: Lang = "en"): OrgLink[] {
  return linksFor(role, `org=${encodeURIComponent(orgId)}`, lang);
}

// The sidebar (ADR-092 N10), in menu order. A page joins a list only once it exists. The roles come from
// LINKS, so a menu can never offer a page the role cannot open.
const COMPANY_MENU: readonly LinkId[] = ["overview", "search", "sites", "payments", "parties", "team", "reports", "edits", "export", "settings"];
/** The site pages, opened for every site at once. */
const ALL_SITES_MENU: readonly LinkId[] = ["attendance", "workers", "materials", "wages", "advances", "cash"];
const SITE_MENU: readonly LinkId[] = ["workers", "attendance", "materials", "wages", "advances", "cash", "reports"];

function menuFor(ids: readonly LinkId[], role: AppRole, query: string, lang: Lang): MenuLink[] {
  return ids.flatMap((id) => {
    const link = LINKS.find((l) => l.id === id && l.roles.includes(role));
    return link ? [{ id, label: t(lang, `link.${id}`), path: `${link.path}?${query}` }] : [];
  });
}

/**
 * The Company menu, and the group of pages that show every site together. An add-on's link (ADR-092)
 * is drawn only while its module is on.
 */
export function companyMenu(role: AppRole, orgId: string, lang: Lang = "en", addOns: readonly string[] = []): { company: MenuLink[]; allSites: MenuLink[] } {
  const query = `org=${encodeURIComponent(orgId)}`;
  const company = menuFor(COMPANY_MENU, role, query, lang);
  // Each goes right after Sites, so the last one added is the first shown.
  const addOnLink = (module: string, id: "requests" | "store" | "subcontractors" | "vehicles" | "tasks" | "invoices", roles: readonly AppRole[]) => {
    if (!addOns.includes(module) || !roles.includes(role)) return;
    company.splice(company.findIndex((l) => l.id === "sites") + 1, 0, { id, label: t(lang, `link.${id}`), path: `/${id}?${query}` });
  };
  addOnLink("company_invoice", "invoices", ["owner", "accountant"]);
  addOnLink("team_tasks", "tasks", ["owner", "project_manager", "supervisor", "accountant"]);
  addOnLink("material_requests", "requests", ["owner", "project_manager"]);
  addOnLink("vehicles", "vehicles", ["owner", "project_manager", "accountant"]);
  addOnLink("subcontractors", "subcontractors", ["owner", "project_manager", "accountant"]);
  addOnLink("store", "store", ["owner", "project_manager"]);
  return {
    company: [...company, { id: "account", label: t(lang, "menu.account"), path: `/account?${query}` }],
    allSites: menuFor(ALL_SITES_MENU, role, query, lang)
  };
}

/**
 * The Site menu. The site's own page is for whoever manages sites. A site that is not approved takes
 * no records (ADR-062), so it offers that page only.
 */
export function siteMenu(role: AppRole, orgId: string, siteId: string, approved = true, lang: Lang = "en"): MenuLink[] {
  const org = `org=${encodeURIComponent(orgId)}`;
  const site = encodeURIComponent(siteId);
  const managesSites = LINKS.some((l) => l.id === "sites" && l.roles.includes(role));
  return [
    ...(managesSites ? [{ id: "site" as const, label: t(lang, "link.site"), path: `/sites/${site}?${org}` }] : []),
    ...(approved ? menuFor(SITE_MENU, role, `${org}&site=${site}`, lang) : [])
  ];
}

/** The sections a role has pages in, in tab order, each with the pages it holds. */
export function groupBySection(links: readonly OrgLink[]): { section: Section; links: OrgLink[] }[] {
  return SECTIONS.map((section) => ({ section, links: links.filter((l) => l.section === section) })).filter((g) => g.links.length > 0);
}
