import { describe, expect, it } from "vitest";
import { companyMenu, groupBySection, orgLinks, siteLinks, siteMenu } from "./links";

const labels = (role: Parameters<typeof orgLinks>[0]) => orgLinks(role, "org-1").map((l) => l.label);

// The same rules the dashboard drew before the v2 restyle, role by role.
describe("orgLinks", () => {
  it("gives the owner every page, Team and Export included", () => {
    expect(labels("owner")).toEqual(["Dashboard", "Daily reports", "Attendance", "Edit review", "Sites", "Materials", "Workers", "Wages", "Advances", "Payment requests", "Team and access", "Settings", "Export"]);
  });

  it("shows Export to the owner only (#135)", () => {
    for (const role of ["project_manager", "supervisor", "accountant"] as const) expect(labels(role)).not.toContain("Export");
  });

  it("shows Settings to the owner only (ADR-092)", () => {
    for (const role of ["project_manager", "supervisor", "accountant"] as const) expect(labels(role)).not.toContain("Settings");
  });

  it("gives a project manager everything except Wages and Team", () => {
    expect(labels("project_manager")).toEqual(["Dashboard", "Daily reports", "Attendance", "Sites", "Materials", "Workers"]);
  });

  it("gives a supervisor Daily reports and Advances on the web", () => {
    expect(labels("supervisor")).toEqual(["Daily reports", "Advances"]);
  });

  it("gives an accountant Workers, Wages, Advances and Payments, and no reports", () => {
    expect(labels("accountant")).toEqual(["Workers", "Wages", "Advances", "Payment requests"]);
  });

  it("keeps Payments from a project manager and a supervisor, who cannot review them", () => {
    for (const role of ["project_manager", "supervisor"] as const) expect(labels(role)).not.toContain("Payment requests");
  });

  it("keeps Advances from a project manager, who cannot read them", () => {
    expect(labels("project_manager")).not.toContain("Advances");
  });

  it("groups the pages into the phone's tabs, and only those the role can use", () => {
    const tabs = (role: Parameters<typeof orgLinks>[0]) => groupBySection(orgLinks(role, "o")).map((g) => [g.section, g.links.map((l) => l.label)]);
    expect(tabs("owner")).toEqual([
      ["today", ["Dashboard", "Attendance", "Edit review"]],
      ["sites", ["Sites", "Materials", "Workers"]],
      ["reports", ["Daily reports", "Wages", "Advances", "Payment requests", "Export"]],
      ["more", ["Team and access", "Settings"]]
    ]);
    expect(tabs("supervisor")).toEqual([["reports", ["Daily reports", "Advances"]]]);
    expect(tabs("accountant")).toEqual([["sites", ["Workers"]], ["reports", ["Wages", "Advances", "Payment requests"]]]);
  });

  it("puts the organisation on every link", () => {
    for (const l of orgLinks("owner", "b49e a&1")) expect(l.path).toMatch(/\?org=b49e%20a%261$/);
  });
});

describe("siteLinks", () => {
  const tabs = (role: Parameters<typeof siteLinks>[0]) => siteLinks(role, "org-1", "site-1").map((l) => l.label);

  it("gives the owner and a project manager every site tab", () => {
    const all = ["Daily reports", "Attendance", "Materials", "Workers", "Wages"];
    expect(tabs("owner")).toEqual(all);
    expect(tabs("project_manager")).toEqual(all.filter((l) => l !== "Wages"));
  });

  it("never gives a supervisor a Wages tab, or any page that sends them away", () => {
    expect(tabs("supervisor")).not.toContain("Wages");
    expect(tabs("supervisor")).toEqual(["Daily reports"]);
  });

  it("gives an accountant Workers and Wages only", () => {
    expect(tabs("accountant")).toEqual(["Workers", "Wages"]);
  });

  it("is a subset of what the role sees in the main nav", () => {
    for (const role of ["owner", "project_manager", "supervisor", "accountant"] as const) {
      const main = labels(role);
      for (const t of tabs(role)) expect(main).toContain(t);
    }
  });

  it("gives a site that is not approved no tabs, for any role", () => {
    for (const role of ["owner", "project_manager", "supervisor", "accountant"] as const) {
      expect(siteLinks(role, "org-1", "site-1", false)).toEqual([]);
      expect(siteLinks(role, "org-1", "site-1", true)).toEqual(siteLinks(role, "org-1", "site-1"));
    }
  });

  it("puts the organisation and the site on every link, escaped", () => {
    for (const l of siteLinks("owner", "o 1", "s&2")) expect(l.path).toMatch(/\?org=o%201&site=s%262$/);
  });
});

const ROLES = ["owner", "project_manager", "supervisor", "accountant"] as const;

describe("companyMenu", () => {
  const menu = (role: (typeof ROLES)[number]) => {
    const { company, allSites } = companyMenu(role, "org-1");
    return [company.map((l) => l.label), allSites.map((l) => l.label)];
  };

  it("gives the owner the whole menu", () => {
    expect(menu("owner")).toEqual([
      ["Dashboard", "Sites", "Payment requests", "Team and access", "Daily reports", "Edit review", "Export", "Settings", "Account"],
      ["Attendance", "Workers", "Materials", "Wages", "Advances"]
    ]);
  });

  it("gives a project manager no money pages and no owner pages", () => {
    expect(menu("project_manager")).toEqual([["Dashboard", "Sites", "Daily reports", "Account"], ["Attendance", "Workers", "Materials"]]);
  });

  it("gives a supervisor Daily reports and Advances", () => {
    expect(menu("supervisor")).toEqual([["Daily reports", "Account"], ["Advances"]]);
  });

  it("gives an accountant the money pages and Workers", () => {
    expect(menu("accountant")).toEqual([["Payment requests", "Account"], ["Workers", "Wages", "Advances"]]);
  });

  it("leaves no page of the role out of the sidebar", () => {
    for (const role of ROLES) {
      const { company, allSites } = companyMenu(role, "org-1");
      const ids = [...company, ...allSites].map((l) => l.id).filter((id) => id !== "account");
      expect([...ids].sort()).toEqual(orgLinks(role, "org-1").map((l) => l.id).sort());
    }
  });
});

describe("siteMenu", () => {
  const menu = (role: (typeof ROLES)[number], approved = true) => siteMenu(role, "org-1", "site-1", approved).map((l) => l.label);

  it("shows each role only its own pages", () => {
    expect(menu("owner")).toEqual(["Dashboard", "Workers", "Attendance", "Materials", "Wages", "Advances", "Daily reports"]);
    expect(menu("project_manager")).toEqual(["Dashboard", "Workers", "Attendance", "Materials", "Daily reports"]);
    expect(menu("supervisor")).toEqual(["Advances", "Daily reports"]);
    expect(menu("accountant")).toEqual(["Workers", "Wages", "Advances"]);
  });

  it("offers only the site's own page while the site is not approved (ADR-062)", () => {
    expect(menu("owner", false)).toEqual(["Dashboard"]);
    expect(menu("project_manager", false)).toEqual(["Dashboard"]);
    expect(menu("supervisor", false)).toEqual([]);
    expect(menu("accountant", false)).toEqual([]);
  });

  it("puts the organisation and the site on every link, escaped", () => {
    const [dashboard, ...pages] = siteMenu("owner", "o 1", "s&2");
    expect(dashboard?.path).toBe("/sites/s%262?org=o%201");
    for (const l of pages) expect(l.path).toMatch(/\?org=o%201&site=s%262$/);
  });

  it("speaks Hindi", () => {
    expect(siteMenu("supervisor", "o", "s", true, "hi").map((l) => l.label)).toEqual(["अग्रिम", "दैनिक रिपोर्ट"]);
  });
});
