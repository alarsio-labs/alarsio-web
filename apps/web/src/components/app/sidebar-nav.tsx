"use client";

import Link from "next/link";
import type { MenuGroup, SiteChoice } from "@/lib/app/nav";
import { groupBySection, type MenuLink, type OrgLink, type Section } from "@/lib/dashboard/links";
import { AccountDetails } from "./account-details";
import { useT } from "./lang-provider";
import { Icon, type IconName } from "./nav-icon";

// The navigation for the user's role in this organisation (docs/DESIGN.md section 5). On a wide
// screen: a sidebar with the Company menu, or the Site menu once a site is picked. On a phone: the
// four tabs at the bottom, the strip of pages under the bar, and the sidebar's menus in a sheet
// (menu-sheet.tsx). What each one lists comes from frameNav() in lib/app/nav.ts.

const SECTION_ICON: Record<Section, IconName> = { today: "calendar", sites: "sites", reports: "reports", more: "more" };

/** The phone's bottom bar: Today, Sites, Reports, More. A tab opens the first page of its section. */
export function SectionTabs({ links, section: here }: { links: readonly OrgLink[]; section: Section | null }) {
  const t = useT();
  const groups = groupBySection(links);
  if (groups.length === 0) return null;
  return (
    <nav className="cx-tabs-bottom" aria-label={t("nav.sections")}>
      <ul>
        {groups.map(({ section, links: pages }) => (
          <li key={section}>
            <Link href={pages[0]?.path ?? "/dashboard"} className="cx-tab" aria-current={section === here ? "page" : undefined}>
              <Icon name={SECTION_ICON[section]} size={20} />
              <span>{t(`section.${section}`)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** The site's pages, or those of the current section, on a phone. Nothing when there is only one. */
export function PageStrip({ links, current, label }: { links: readonly MenuLink[]; current: MenuLink | null; label: string }) {
  if (links.length < 2) return null;
  return (
    <nav className="cx-strip" aria-label={label}>
      <ul>
        {links.map((l) => (
          <li key={l.id}>
            <Link href={l.path} aria-current={l.id === current?.id ? "page" : undefined}>{l.label}</Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** The site switcher: a native <details>, so it opens without JavaScript. It closes when the page changes. */
export function SiteSwitch({ site, choices, page }: { site: SiteChoice | null; choices: readonly SiteChoice[]; page: string }) {
  const t = useT();
  if (choices.length === 0) return null;
  return (
    <AccountDetails key={page} className="cx-switch">
      <summary aria-label={site ? `${t("nav.changeSite")}: ${site.name}` : undefined}>
        <Icon name="sites" size={18} />
        <span className="cx-switch-name">{site?.name ?? t("nav.pickSite")}</span>
        <Icon name="chevrons" size={16} />
      </summary>
      <ul>
        {choices.map((c) => (
          <li key={c.id}>
            <Link href={c.path} aria-current={c.id === site?.id ? "true" : undefined}>{c.name}</Link>
          </li>
        ))}
      </ul>
    </AccountDetails>
  );
}

/** The menus themselves, the same in the sidebar and in the phone's sheet. */
export function MenuGroups({ groups, current }: { groups: readonly MenuGroup[]; current: MenuLink | null }) {
  const t = useT();
  return (
    <>
      {groups.map((g) => (
        <nav key={g.title} className="cx-menu" aria-label={t(`nav.${g.title}`)}>
          {g.title !== "thisSite" && <p className="cx-menu-title" aria-hidden="true">{t(`nav.${g.title}`)}</p>}
          <ul>
            {g.links.map((l) => (
              <li key={l.id}>
                <Link href={l.path} aria-current={l.id === current?.id ? "page" : undefined}>
                  <Icon name={l.id === "site" ? "overview" : l.id} />
                  <span>{l.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ))}
    </>
  );
}
