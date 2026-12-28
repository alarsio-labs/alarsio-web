import { createElement as h, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderStatic as html } from "@/test-support/render";
import type { Column } from "./data-table";

// next/link needs the Next runtime; a plain <a> is enough to check what we draw.
vi.mock("next/link", () => ({
  default: (p: { href: string; className?: string; title?: string; children?: ReactNode }) =>
    h("a", { href: p.href, className: p.className, title: p.title }, p.children)
}));
vi.mock("./lang-provider", () => import("@/test-support/lang-mock"));

const { DataTable } = await import("./data-table");
const { FilterBar } = await import("./filter-bar");
const { ExportBar } = await import("./export-bar");
const { SummaryBar } = await import("./summary-bar");
const { SourceTag } = await import("./source-tag");
const { ActionButton, ActionLink } = await import("./row-actions");

type Row = { id: string; n: number };
const rows: Row[] = [1, 2, 3, 4, 5].map((n) => ({ id: `r${n}`, n }));
const columns: Column<Row>[] = [
  { key: "n", label: "Number", sortable: true, render: (r) => `row ${r.n}` },
  { key: "act", label: "Actions", noPrint: true, render: () => "go" }
];
const table = (extra: Record<string, unknown>) =>
  html(h(DataTable<Row>, { caption: "Numbers", columns, rows, rowKey: (r: Row) => r.id, empty: "None yet.", ...extra }));

describe("DataTable", () => {
  it("shows the empty text when there are no rows", () => {
    expect(table({ rows: [] })).toBe('<p class="ax-empty">None yet.</p>');
  });

  it("links a sortable header to the other direction and marks it", () => {
    const out = table({ sort: { key: "n", dir: "asc", href: (key: string, dir: string) => `?sort=${key}&dir=${dir}` } });
    expect(out).toContain('aria-sort="ascending"');
    expect(out).toContain('href="?sort=n&dir=desc"');
  });

  it("hides rows off the page on screen but keeps them for print", () => {
    const out = table({ paging: { page: 2, size: 2, href: (n: number) => `?page=${n}` } });
    expect(out.match(/ax-off-page/g)).toHaveLength(3);
    expect(out).toContain("row 5");
    expect(out).toContain("Page 2 of 3");
    expect(out).toContain('href="?page=1"');
    expect(out).toContain('href="?page=3"');
  });

  it("draws no pager for one page", () => {
    expect(table({ paging: { page: 1, href: () => "?" } })).not.toContain("ax-pager");
  });

  it("leaves a button column out of print", () => {
    expect(table({})).toContain('class="ax-noprint"');
  });
});

describe("FilterBar", () => {
  const values = { from: "2026-12-01", to: "", person: "", q: "ravi" };
  const out = html(
    h(FilterBar, {
      hidden: { org: "o1" },
      values,
      dates: true,
      search: "Search",
      selects: [{ name: "site", label: "Site", allLabel: "All", value: "s1", options: [{ id: "s1", name: "Rohini" }] }],
      clearHref: "?org=o1"
    })
  );

  it("is a GET form that carries the page's own params", () => {
    expect(out).toContain('method="get"');
    expect(out).toContain('name="org" value="o1"');
    expect(out).toContain('name="from" type="date" defaultValue="2026-12-01"');
    expect(out).toContain('name="q" type="search" defaultValue="ravi"');
    expect(out).toContain("Rohini");
  });

  it("offers Clear only when a filter is set", () => {
    expect(out).toContain('href="?org=o1"');
    const none = html(h(FilterBar, { hidden: {}, values: { from: "", to: "", person: "", q: "" }, clearHref: "?org=o1" }));
    expect(none).not.toContain("href=");
  });
});

describe("the small pieces", () => {
  it("shows totals, tags, exports and named icon actions", () => {
    expect(html(h(SummaryBar, { items: [{ label: "Credit", value: "₹500" }] }))).toContain("<dt>Credit</dt><dd>₹500</dd>");
    expect(html(h(SourceTag, { source: "office" }))).toContain("Office");
    expect(html(h(SourceTag, { source: "site", lang: "hi" }))).toContain("साइट");
    expect(html(h(ExportBar, { excelHref: "/payments/export?org=o1" }))).toContain('href="/payments/export?org=o1"');
    expect(html(h(ActionButton, { icon: "undo", label: "Undo payment" }))).toContain('<span class="sr-only">Undo payment</span>');
    expect(html(h(ActionLink, { icon: "view", label: "Open", href: "/x" }))).toContain('title="Open"');
  });
});
