"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { frameNav } from "@/lib/app/nav";
import type { Membership } from "@/lib/dashboard/memberships";
import type { MenuSite } from "@/lib/sites/menu";
import { AppTopBar, Crumbs } from "./app-top-bar";
import { useLang, useT } from "./lang-provider";
import type { NameState } from "@/app/(app)/account-actions";

// The console frame for the page being shown (docs/DESIGN.md section 4): the top bar,
// the sidebar and the breadcrumb above the page. The organisation is the page's own ?org=
// and the site its ?site= or /sites/<id>; a layout cannot read the query string, so this one small piece
// runs on the client. With no ?org= (the dashboard hub) there are no menus and no
// breadcrumb. Which links appear is a convenience; every page checks the role again
// and RLS decides what is read.
export function AppFrame({
  memberships,
  sites,
  requestOrgs = [],
  storeOrgs = [],
  email,
  name,
  updateName,
  signOut
}: {
  memberships: readonly Membership[];
  sites: readonly MenuSite[];
  /** The organisations with the Material requests add-on on. */
  requestOrgs?: readonly string[];
  /** The organisations with the Store add-on on. */
  storeOrgs?: readonly string[];
  email?: string;
  name?: string | null;
  updateName?: (prev: NameState, form: FormData) => Promise<NameState>;
  signOut: (form: FormData) => void | Promise<void>;
}) {
  const lang = useLang();
  const t = useT();
  const pathname = usePathname();
  const query = useSearchParams();
  const org = query.get("org");
  const current = memberships.find((m) => m.orgId === org) ?? null;
  const nav = current && frameNav(current, sites, pathname, query.get("site"), lang, requestOrgs.includes(current.orgId), storeOrgs.includes(current.orgId));
  return (
    <>
      <AppTopBar
        orgName={current?.orgName}
        roleLabel={current ? t(`role.${current.role}`) : undefined}
        email={email}
        name={name}
        updateName={updateName}
        nav={nav}
        signOut={signOut}
      />
      {current && <Crumbs orgName={current.orgName} siteName={nav?.site?.name} pageLabel={nav?.current?.label} />}
    </>
  );
}
