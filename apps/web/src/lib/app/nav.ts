import { companyMenu, orgLinks, siteMenu, type MenuLink, type OrgLink, type Section } from "@/lib/dashboard/links";
import { homeFor, type Membership } from "@/lib/dashboard/memberships";
import type { Lang } from "@/lib/i18n";
import type { MenuSite } from "@/lib/sites/menu";
import { UUID } from "@/lib/uuid";

/**
 * The link to mark as current for a pathname: the link whose path (without its
 * query) is the pathname or a parent of it, so /sites/<id> keeps "Sites" active.
 * Null when the page is not one of the links.
 */
export function activeLink<L extends { path: string }>(links: readonly L[], pathname: string): L | null {
  const path = pathname.split("?")[0] ?? pathname;
  let best: L | null = null;
  for (const link of links) {
    const base = link.path.split("?")[0] ?? link.path;
    if (path === base || path.startsWith(`${base}/`)) {
      if (!best || base.length > (best.path.split("?")[0] ?? "").length) best = link;
    }
  }
  return best;
}

/** The site a page is about: /sites/<id>, or ?site= on the pages that filter by site. */
export function siteInUrl(pathname: string, siteParam: string | null): string | null {
  const id = /^\/sites\/([^/]+)/.exec(pathname)?.[1] ?? siteParam;
  return id && UUID.test(id) ? id : null;
}

export type MenuGroup = { title: "company" | "allSites" | "thisSite"; links: MenuLink[] };
export type SiteChoice = { id: string; name: string; path: string };
export type FrameNav = {
  /** The organisation's home for this role: where "Back to Company" goes. */
  home: string;
  /** The picked site, or null for the Company menu. */
  site: SiteChoice | null;
  groups: MenuGroup[];
  current: MenuLink | null;
  /** The switcher: each site with the page it opens. */
  choices: SiteChoice[];
  /** The phone's bottom bar, and the section the page is in. */
  tabs: OrgLink[];
  section: Section | null;
  /** The strip under the bar on a phone: the site's pages, or the pages of the current section. */
  strip: MenuLink[];
};

/** Everything the frame draws for one page of one organisation (docs/DESIGN.md section 5). */
export function frameNav(membership: Membership, allSites: readonly MenuSite[], pathname: string, siteParam: string | null, lang: Lang, requests = false, store = false): FrameNav {
  const { role, orgId } = membership;
  const sites = allSites.filter((s) => s.orgId === orgId);
  const menuOf = (s: MenuSite) => siteMenu(role, orgId, s.id, s.approved, lang);

  const siteId = siteInUrl(pathname, siteParam);
  const picked = sites.find((s) => s.id === siteId);
  const pickedMenu = picked ? menuOf(picked) : [];
  const company = companyMenu(role, orgId, lang, requests, store);
  const groups: MenuGroup[] =
    pickedMenu.length > 0
      ? [{ title: "thisSite", links: pickedMenu }]
      : [
          { title: "company", links: company.company },
          { title: "allSites", links: company.allSites }
        ];
  const current = activeLink(groups.flatMap((g) => g.links), pathname);

  // Another site opens on the same page when it has it, else on its first page.
  const choices = sites.flatMap((s) => {
    const menu = menuOf(s);
    const to = menu.find((l) => l.id === current?.id) ?? menu[0];
    return to && (!s.archived || s.id === siteId) ? [{ id: s.id, name: s.name, path: to.path }] : [];
  });

  const tabs = orgLinks(role, orgId, lang);
  const section = activeLink(tabs, pathname)?.section ?? null;
  return {
    home: homeFor([membership]) ?? "/dashboard",
    site: pickedMenu.length > 0 ? (choices.find((c) => c.id === siteId) ?? null) : null,
    groups: groups.filter((g) => g.links.length > 0),
    current,
    choices,
    tabs,
    section,
    strip: pickedMenu.length > 0 ? pickedMenu : tabs.filter((l) => l.section === section)
  };
}
