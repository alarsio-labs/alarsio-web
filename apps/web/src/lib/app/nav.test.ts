import { describe, expect, it } from "vitest";
import { orgLinks } from "@/lib/dashboard/links";
import type { Membership } from "@/lib/dashboard/memberships";
import type { MenuSite } from "@/lib/sites/menu";
import { activeLink, frameNav, siteInUrl } from "./nav";

const links = orgLinks("owner", "org-1");

describe("activeLink", () => {
  it("marks the tab whose page is open", () => {
    expect(activeLink(links, "/overview")?.label).toBe("Dashboard");
    expect(activeLink(links, "/wages")?.label).toBe("Wages");
  });

  it("keeps the module's tab on its detail pages", () => {
    expect(activeLink(links, "/sites/0fe85e14")?.label).toBe("Sites");
    expect(activeLink(links, "/sites/new")?.label).toBe("Sites");
    expect(activeLink(links, "/wages/period-1")?.label).toBe("Wages");
  });

  it("ignores the query string", () => {
    expect(activeLink(links, "/workers?org=org-1&page=2")?.label).toBe("Workers");
  });

  it("marks nothing on a page that is not a tab, or on a look-alike path", () => {
    expect(activeLink(links, "/dashboard")).toBeNull();
    expect(activeLink(links, "/sitesmap")).toBeNull();
  });

  it("only offers the role's own tabs", () => {
    expect(activeLink(orgLinks("accountant", "org-1"), "/overview")).toBeNull();
  });
});

const A = "0fe85e14-1111-4222-8333-444455556666";
const B = "1fe85e14-1111-4222-8333-444455556666";

describe("siteInUrl", () => {
  it("reads the site page's own id, or ?site=", () => {
    expect(siteInUrl(`/sites/${A}`, null)).toBe(A);
    expect(siteInUrl("/workers", A)).toBe(A);
    expect(siteInUrl("/wages/period-1", A)).toBe(A);
  });

  it("finds no site on a company page, or in a value that is not an id", () => {
    expect(siteInUrl("/sites", null)).toBeNull();
    expect(siteInUrl("/sites/new", null)).toBeNull();
    expect(siteInUrl("/workers", "all")).toBeNull();
  });
});

describe("frameNav", () => {
  const member = (role: Membership["role"]): Membership => ({ orgId: "org-1", orgName: "Shree Builders", role });
  const site = (id: string, name: string, over: Partial<MenuSite> = {}): MenuSite => ({ id, orgId: "org-1", name, archived: false, approved: true, ...over });
  const sites = [site(A, "Rohini"), site(B, "Dwarka")];
  const titles = (n: ReturnType<typeof frameNav>) => n.groups.map((g) => g.title);

  it("shows the Company menu until a site is picked", () => {
    const nav = frameNav(member("owner"), sites, "/overview", null, "en");
    expect(titles(nav)).toEqual(["company", "allSites"]);
    expect(nav.site).toBeNull();
    expect(nav.current?.id).toBe("overview");
    expect(nav.section).toBe("today");
  });

  it("shows the Site menu and the site's name once one is picked", () => {
    const nav = frameNav(member("owner"), sites, `/sites/${A}`, null, "en");
    expect(titles(nav)).toEqual(["thisSite"]);
    expect(nav.site?.name).toBe("Rohini");
    expect(nav.current?.id).toBe("site");
    expect(nav.home).toBe("/overview?org=org-1");
    expect(nav.strip.map((l) => l.id)).toEqual(["site", "workers", "attendance", "materials", "wages", "advances", "cash", "reports"]);
  });

  it("keeps the page when the site changes", () => {
    const nav = frameNav(member("owner"), sites, "/workers", A, "en");
    expect(nav.choices.map((c) => c.path)).toEqual([`/workers?org=org-1&site=${A}`, `/workers?org=org-1&site=${B}`]);
  });

  it("opens the site's first page from a page no site has", () => {
    expect(frameNav(member("owner"), sites, "/team", null, "en").choices[1]?.path).toBe(`/sites/${B}?org=org-1`);
    expect(frameNav(member("accountant"), sites, "/payments", null, "en").choices[1]?.path).toBe(`/workers?org=org-1&site=${B}`);
  });

  it("falls back to the Company menu for a site it does not know, or of another organisation", () => {
    expect(titles(frameNav(member("owner"), [], "/workers", A, "en"))).toEqual(["company", "allSites"]);
    const foreign = [site(A, "Rohini", { orgId: "org-2" })];
    const nav = frameNav(member("owner"), foreign, "/workers", A, "en");
    expect(titles(nav)).toEqual(["company", "allSites"]);
    expect(nav.choices).toEqual([]);
  });

  it("offers an unapproved site only to those with a page for it", () => {
    const waiting = [site(A, "Rohini", { approved: false })];
    expect(frameNav(member("owner"), waiting, "/workers", null, "en").choices[0]?.path).toBe(`/sites/${A}?org=org-1`);
    const accountant = frameNav(member("accountant"), waiting, "/workers", A, "en");
    expect(accountant.choices).toEqual([]);
    expect(titles(accountant)).toEqual(["company", "allSites"]);
  });

  it("leaves an archived site out of the switcher, unless it is the open one", () => {
    const old = [site(A, "Rohini", { archived: true }), site(B, "Dwarka")];
    expect(frameNav(member("owner"), old, "/sites", null, "en").choices.map((c) => c.id)).toEqual([B]);
    expect(frameNav(member("owner"), old, `/sites/${A}`, null, "en").site?.name).toBe("Rohini");
  });

  it("marks Account, which is in no section", () => {
    const nav = frameNav(member("supervisor"), sites, "/account", null, "en");
    expect(nav.current?.id).toBe("account");
    expect(nav.section).toBeNull();
    expect(nav.strip).toEqual([]);
  });
});
