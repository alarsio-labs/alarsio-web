import { describe, expect, it } from "vitest";
import { companyMenu, groupBySection, orgLinks, siteMenu } from "./links";

const labels = (role: Parameters<typeof orgLinks>[0]) => orgLinks(role, "org-1").map((l) => l.label);

// The same rules the dashboard drew before the v2 restyle, role by role.
describe("orgLinks", () => {
  it("gives the owner every page, Team and Export included", () => {
    expect(labels("owner")).toEqual(["Dashboard", "Daily reports", "Attendance", "Edit review", "Sites", "Materials", "Workers", "Search", "Wages", "Advances", "Cash", "Payment requests", "Parties", "Team and access", "Settings", "Export"]);
  });

  it("shows Export to the owner only (#135)", () => {
    for (const role of ["project_manager", "supervisor", "accountant"] as const) expect(labels(role)).not.toContain("Export");
  });

  it("shows Settings to the owner only (ADR-092)", () => {
    for (const role of ["project_manager", "supervisor", "accountant"] as const) expect(labels(role)).not.toContain("Settings");
  });

  it("gives a project manager everything except Wages and Team", () => {
    expect(labels("project_manager")).toEqual(["Dashboard", "Daily reports", "Attendance", "Sites", "Materials", "Workers", "Search"]);
  });

  it("gives a supervisor Daily reports and Advances on the web", () => {
    expect(labels("supervisor")).toEqual(["Daily reports", "Advances", "Cash"]);
  });

  it("gives an accountant Workers, Wages, Advances and Payments, and no reports", () => {
    expect(labels("accountant")).toEqual(["Workers", "Search", "Wages", "Advances", "Cash", "Payment requests", "Parties"]);
  });

  it("keeps Payments from a project manager and a supervisor, who cannot review them", () => {
    for (const role of ["project_manager", "supervisor"] as const) expect(labels(role)).not.toContain("Payment requests");
  });

  it("keeps Advances from a project manager, who cannot read them", () => {
    expect(labels("project_manager")).not.toContain("Advances");
    expect(labels("project_manager")).not.toContain("Cash");
  });

  it("groups the pages into the phone's tabs, and only those the role can use", () => {
    const tabs = (role: Parameters<typeof orgLinks>[0]) => groupBySection(orgLinks(role, "o")).map((g) => [g.section, g.links.map((l) => l.label)]);
    expect(tabs("owner")).toEqual([
      ["today", ["Dashboard", "Attendance", "Edit review"]],
      ["sites", ["Sites", "Materials", "Workers", "Search"]],
      ["reports", ["Daily reports", "Wages", "Advances", "Cash", "Payment requests", "Parties", "Export"]],
      ["more", ["Team and access", "Settings"]]
    ]);
    expect(tabs("supervisor")).toEqual([["reports", ["Daily reports", "Advances", "Cash"]]]);
    expect(tabs("accountant")).toEqual([["sites", ["Workers", "Search"]], ["reports", ["Wages", "Advances", "Cash", "Payment requests", "Parties"]]]);
  });

  it("puts the organisation on every link", () => {
    for (const l of orgLinks("owner", "b49e a&1")) expect(l.path).toMatch(/\?org=b49e%20a%261$/);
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
      ["Dashboard", "Search", "Sites", "Payment requests", "Parties", "Team and access", "Daily reports", "Edit review", "Export", "Settings", "Account"],
      ["Attendance", "Workers", "Materials", "Wages", "Advances", "Cash"]
    ]);
  });

  it("gives a project manager no money pages and no owner pages", () => {
    expect(menu("project_manager")).toEqual([["Dashboard", "Search", "Sites", "Daily reports", "Account"], ["Attendance", "Workers", "Materials"]]);
  });

  it("gives a supervisor Daily reports and Advances", () => {
    expect(menu("supervisor")).toEqual([["Daily reports", "Account"], ["Advances", "Cash"]]);
  });

  it("gives an accountant the money pages and Workers", () => {
    expect(menu("accountant")).toEqual([["Search", "Payment requests", "Parties", "Account"], ["Workers", "Wages", "Advances", "Cash"]]);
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
    expect(menu("owner")).toEqual(["Dashboard", "Workers", "Attendance", "Materials", "Wages", "Advances", "Cash", "Daily reports"]);
    expect(menu("project_manager")).toEqual(["Dashboard", "Workers", "Attendance", "Materials", "Daily reports"]);
    expect(menu("supervisor")).toEqual(["Advances", "Cash", "Daily reports"]);
    expect(menu("accountant")).toEqual(["Workers", "Wages", "Advances", "Cash"]);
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
    expect(siteMenu("supervisor", "o", "s", true, "hi").map((l) => l.label)).toEqual(["अग्रिम", "नकद", "दैनिक रिपोर्ट"]);
  });
});

describe("material requests in the Company menu (#476)", () => {
  const ids = (role: "owner" | "accountant", on: boolean) => companyMenu(role, "org-1", "en", on ? ["material_requests"] : []).company.map((l) => l.id);
  it("is drawn for the office only while the module is on", () => {
    expect(ids("owner", true)).toContain("requests");
    expect(ids("owner", false)).not.toContain("requests");
    expect(ids("accountant", true)).not.toContain("requests");
  });
});

describe("subcontractors in the Company menu (#478)", () => {
  const ids = (role: "owner" | "accountant" | "supervisor", on: boolean) =>
    companyMenu(role, "org-1", "en", on ? ["subcontractors"] : []).company.map((l) => l.id);
  it("is drawn for those who set up work or pay, only while the module is on", () => {
    expect(ids("owner", true)).toContain("subcontractors");
    expect(ids("accountant", true)).toContain("subcontractors");
    expect(ids("supervisor", true)).not.toContain("subcontractors");
    expect(ids("owner", false)).not.toContain("subcontractors");
  });
});

describe("vehicles in the Company menu (#480)", () => {
  const ids = (role: "owner" | "accountant" | "supervisor", on: boolean) =>
    companyMenu(role, "org-1", "en", on ? ["vehicles"] : []).company.map((l) => l.id);
  it("is drawn for those who set up vehicles or pay, only while the module is on", () => {
    expect(ids("owner", true)).toContain("vehicles");
    expect(ids("accountant", true)).toContain("vehicles");
    expect(ids("supervisor", true)).not.toContain("vehicles");
    expect(ids("owner", false)).not.toContain("vehicles");
  });
});

describe("tasks in the Company menu (#481)", () => {
  const ids = (role: "owner" | "supervisor", on: boolean) =>
    companyMenu(role, "org-1", "en", on ? ["team_tasks"] : []).company.map((l) => l.id);
  it("is drawn for anyone a task can be given to, only while the module is on", () => {
    expect(ids("owner", true)).toContain("tasks");
    expect(ids("supervisor", true)).toContain("tasks");
    expect(ids("owner", false)).not.toContain("tasks");
  });
});

describe("invoices in the Company menu (#482)", () => {
  const ids = (role: "owner" | "accountant" | "project_manager" | "supervisor", on: boolean) =>
    companyMenu(role, "org-1", "en", on ? ["company_invoice"] : []).company.map((l) => l.id);
  it("is drawn for the owner and an accountant, only while the module is on", () => {
    expect(ids("owner", true)).toContain("invoices");
    expect(ids("accountant", true)).toContain("invoices");
    expect(ids("project_manager", true)).not.toContain("invoices");
    expect(ids("supervisor", true)).not.toContain("invoices");
    expect(ids("owner", false)).not.toContain("invoices");
  });
});
