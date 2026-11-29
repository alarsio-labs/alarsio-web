import Link from "next/link";
import { getMembershipRows } from "@/lib/supabase/server";
import { activeLink } from "@/lib/app/nav";
import { siteLinks } from "@/lib/dashboard/links";
import { toMemberships } from "@/lib/dashboard/memberships";
import { buttonClasses } from "./button";

// The pages this person can open for one site (siteLinks), so a site's workers, wages and
// reports are a click apart. `pathname` marks the tab the page is on; on the site page
// itself none is current. The role comes from the memberships the layout already read.
export async function SiteTabs({ org, siteId, pathname, approved = true }: { org: string; siteId: string; pathname: string; approved?: boolean }) {
  const role = toMemberships(await getMembershipRows()).find((m) => m.orgId === org)?.role;
  const links = role ? siteLinks(role, org, siteId, approved) : [];
  if (links.length === 0) return null;
  const here = activeLink(links, pathname);
  return (
    <nav aria-label="This site" className="flex flex-wrap gap-2">
      {links.map((l) => (
        <Link key={l.path} href={l.path} className={buttonClasses(l === here ? "primary" : "secondary")} aria-current={l === here ? "page" : undefined}>
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
