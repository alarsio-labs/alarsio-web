import { createElement as h, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { frameNav } from "@/lib/app/nav";
import { orgLinks } from "@/lib/dashboard/links";
import type { Membership } from "@/lib/dashboard/memberships";
import { renderStatic as html } from "@/test-support/render";

// next/link needs the Next runtime; a plain <a> is enough to check what we draw.
vi.mock("next/link", () => ({
  default: (p: { href: string; className?: string; children?: ReactNode; "aria-current"?: string }) =>
    h("a", { href: p.href, className: p.className, "aria-current": p["aria-current"] }, p.children)
}));

// These use hooks, and the static renderer below runs plain functions only.
vi.mock("./account-details", () => ({
  AccountDetails: (p: { children?: ReactNode; className?: string }) => h("details", { className: p.className ?? "cx-account" }, p.children)
}));
vi.mock("./theme-switch", () => ({ ThemeSwitch: () => h("fieldset", { className: "cx-theme" }) }));
vi.mock("./language-switch", () => ({ LanguageSwitch: () => h("fieldset", { className: "cx-theme" }) }));
vi.mock("./menu-sheet", () => ({ MenuSheet: (p: { children?: ReactNode }) => h("dialog", null, p.children) }));
vi.mock("./top-search", () => ({ TopSearch: (p: { href: string }) => h("a", { href: p.href, className: "cx-search" }) }));
vi.mock("./lang-provider", () => import("@/test-support/lang-mock"));

const { Button, ButtonLink } = await import("./button");
const { DataTable } = await import("./data-table");
const { PageStrip, SectionTabs, SiteSwitch } = await import("./sidebar-nav");
const { AppTopBar } = await import("./app-top-bar");
const { StatCard, progressPercent } = await import("./stat-card");
const { StatusTag } = await import("./status-tag");

describe("StatCard", () => {
  it("stays ink at 0 even when it can alert", () => {
    const out = html(h(StatCard, { label: "To approve", value: 0, alertAbove0: true }));
    expect(out).not.toContain("ax-stat-alert");
  });

  it("turns red-deep above 0 only when asked to", () => {
    expect(html(h(StatCard, { label: "To approve", value: 3, alertAbove0: true }))).toContain("ax-stat-alert");
    expect(html(h(StatCard, { label: "Active sites", value: 3 }))).not.toContain("ax-stat-alert");
  });

  it("formats the number in the Indian style", () => {
    expect(html(h(StatCard, { label: "Workers", value: 125000 }))).toContain("1,25,000");
  });
});

describe("StatusTag", () => {
  it("takes its tone from the word", () => {
    expect(html(h(StatusTag, { children: "Sent back" }))).toContain("ax-tag-action");
    expect(html(h(StatusTag, { children: "Low stock" }))).toContain("ax-tag-attention");
    expect(html(h(StatusTag, { children: "Approved" }))).toContain("ax-tag-ink");
    expect(html(h(StatusTag, { children: "Draft" }))).toContain("ax-tag-muted");
  });

  it("lets the caller set the tone", () => {
    expect(html(h(StatusTag, { children: "3 pending", tone: "action" }))).toContain("ax-tag-action");
  });
});

describe("Button", () => {
  it("is primary by default, and a button that does not submit unless told to", () => {
    const out = html(h(Button, { children: "Approve" }));
    expect(out).toContain("ax-btn-primary");
    expect(out).toContain('type="button"');
  });

  it("draws a secondary outline and a full-width link", () => {
    expect(html(h(Button, { variant: "secondary", type: "submit", children: "Back" }))).toContain("ax-btn-secondary");
    expect(html(h(ButtonLink, { href: "/export", full: true, children: "Export data" }))).toContain("ax-btn-full");
  });
});

const SITE = "0fe85e14-1111-4222-8333-444455556666";
const navFor = (role: Membership["role"], pathname: string, site: string | null = null) =>
  frameNav(
    { orgId: "org-1", orgName: "Shree Builders", role },
    [{ id: SITE, orgId: "org-1", name: "Rohini", archived: false, approved: true }],
    pathname,
    site,
    "en"
  );

describe("SectionTabs", () => {
  const links = orgLinks("owner", "org-1");

  it("draws the four tabs and marks the section of the current page", () => {
    const out = html(h(SectionTabs, { links, section: "sites" }));
    for (const word of ["Today", "Sites", "Reports", "More"]) expect(out).toContain(`>${word}<`);
    expect(out.match(/aria-current="page"/g)).toHaveLength(1);
    expect(out).toMatch(/aria-current="page"[^>]*>(<svg.*?<\/svg>)<span>Sites</);
  });

  it("opens the first page of each section", () => {
    const out = html(h(SectionTabs, { links, section: null }));
    expect(out).toContain('href="/overview?org=org-1"');
    expect(out).toContain('href="/reports?org=org-1"');
    expect(out).toContain('href="/team?org=org-1"');
  });

  it("shows a role only the tabs it can use", () => {
    const out = html(h(SectionTabs, { links: orgLinks("accountant", "org-1"), section: null }));
    expect(out).toContain(">Sites<");
    expect(out).toContain(">Reports<");
    expect(out).not.toContain(">Today<");
    expect(out).not.toContain(">More<");
  });

  it("draws nothing when there are no links", () => {
    expect(html(h(SectionTabs, { links: [], section: null }))).toBe("");
  });
});

describe("PageStrip", () => {
  const strip = (nav: ReturnType<typeof navFor>) => html(h(PageStrip, { links: nav.strip, current: nav.current, label: "Pages" }));

  it("lists the pages of the current section and marks the current one", () => {
    const out = strip(navFor("owner", "/workers"));
    expect(out).toContain(">Sites<");
    expect(out).toContain(">Materials<");
    expect(out).toContain(">Workers<");
    expect(out).not.toContain(">Wages<");
    expect(out.match(/aria-current="page"/g)).toHaveLength(1);
  });

  it("lists the site's pages once a site is picked", () => {
    const out = strip(navFor("owner", "/workers", SITE));
    expect(out).toContain(">Wages<");
    expect(out).toContain(`href="/materials?org=org-1&site=${SITE}"`);
    expect(out.match(/aria-current="page"/g)).toHaveLength(1);
  });

  it("draws nothing for a section with one page", () => {
    const nav = navFor("accountant", "/workers");
    expect(strip({ ...nav, strip: nav.strip.slice(0, 1) })).toBe("");
  });
});

describe("SiteSwitch", () => {
  it("asks for a site, then names the picked one and marks it in the list", () => {
    const before = navFor("owner", "/overview");
    expect(html(h(SiteSwitch, { site: before.site, choices: before.choices, page: "" }))).toContain(">Pick a site<");
    const after = navFor("owner", "/workers", SITE);
    const out = html(h(SiteSwitch, { site: after.site, choices: after.choices, page: "" }));
    expect(out).not.toContain("Pick a site");
    expect(out).toContain(`href="/workers?org=org-1&site=${SITE}" aria-current="true"`);
  });

  it("draws nothing when there is no site to pick", () => {
    expect(html(h(SiteSwitch, { site: null, choices: [], page: "" }))).toBe("");
  });
});

describe("AppTopBar", () => {
  const signOut = () => undefined;
  const bar = (nav: ReturnType<typeof navFor>) => html(h(AppTopBar, { orgName: "Shree Builders", roleLabel: "Owner", nav, signOut }));

  it("draws the Company menu in the sidebar and in the phone's sheet, and the tabs at the bottom", () => {
    const out = bar(navFor("owner", "/sites"));
    expect(out).toContain("cx-side");
    expect(out).toContain("<dialog>");
    expect(out).toContain("cx-tabs-bottom");
    expect(out.match(/>Company</g)).toHaveLength(2);
    // The sheet, the strip, the sidebar and the bottom bar.
    expect(out.match(/aria-current="page"/g)).toHaveLength(4);
    expect(out).not.toContain("Back to Company");
    expect(out).toContain(">Shree Builders<");
  });

  it("names the picked site in the bar, with the way back to Company", () => {
    const out = bar(navFor("owner", `/sites/${SITE}`));
    expect(out).toContain('<span class="cx-where-site">Rohini</span>');
    expect(out).toMatch(/href="\/overview\?org=org-1" class="cx-back"/);
    expect(out).not.toContain(">Company<");
  });

  it("shows a supervisor only their own links", () => {
    const out = bar(navFor("supervisor", "/reports"));
    for (const word of ["Wages", "Workers", "Team and access", "Settings"]) expect(out).not.toContain(`>${word}<`);
  });

  it("keeps Sign out in the account menu, with or without an organisation", () => {
    const out = html(h(AppTopBar, { email: "owner@example.com", signOut }));
    expect(out).not.toContain("cx-side");
    expect(out).not.toContain("<dialog>");
    expect(out).toContain('aria-label="Account"');
    expect(out).toContain("Sign out");
    expect(out).toContain("owner@example.com");
  });
});

describe("StatCard details", () => {
  it("draws the open link only with an href, and a bar only with something to measure", () => {
    const plain = html(h(StatCard, { label: "Active sites", value: 2 }));
    expect(plain).not.toContain("ax-stat-link");
    expect(plain).not.toContain("ax-meter");
    const full = html(h(StatCard, { label: "Active sites", value: 2, href: "/sites?org=o1", foot: "of 3 sites", progress: { value: 2, max: 3 } }));
    expect(full).toContain('href="/sites?org=o1"');
    expect(full).toContain("of 3 sites");
    expect(full).toContain("width:67%");
    expect(html(h(StatCard, { label: "x", value: 0, progress: { value: 0, max: 0 } }))).not.toContain("ax-meter");
  });

  it("keeps the bar inside 0 to 100 percent", () => {
    expect(progressPercent({ value: 5, max: 2 })).toBe(100);
    expect(progressPercent({ value: -1, max: 2 })).toBe(0);
    expect(progressPercent(undefined)).toBeNull();
  });
});

describe("DataTable", () => {
  type Row = { id: string; site: string; present: number };
  const rows: Row[] = [{ id: "1", site: "Baner", present: 18 }];
  const columns = [
    { key: "site", label: "Site", render: (r: Row) => r.site },
    { key: "present", label: "Present", numeric: true, render: (r: Row) => String(r.present) }
  ];

  it("gives every header a scope, and the first cell of each row a row header", () => {
    const out = html(h(DataTable<Row>, { caption: "Today by site", columns, rows, rowKey: (r) => r.id, empty: "No sites" }));
    expect(out.match(/scope="col"/g)).toHaveLength(2);
    expect(out).toContain('<th scope="row">Baner</th>');
    expect(out).toContain("<caption");
  });

  it("keeps a minimum width so columns do not squash", () => {
    const out = html(h(DataTable<Row>, { caption: "x", columns, rows, rowKey: (r) => r.id, empty: "", minWidth: 720 }));
    expect(out).toContain("min-width:720px");
  });

  it("shows the empty sentence instead of an empty table", () => {
    const out = html(h(DataTable<Row>, { caption: "x", columns, rows: [], rowKey: (r) => r.id, empty: "No sites yet." }));
    expect(out).toBe('<p class="ax-empty">No sites yet.</p>');
  });
});
