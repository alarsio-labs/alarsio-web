import { createElement as h } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderStatic as html } from "@/test-support/render";

vi.mock("./lang-provider", () => import("@/test-support/lang-mock"));

const { PageSkeleton } = await import("./page-skeleton");

const count = (out: string, needle: string) => out.split(needle).length - 1;

describe("PageSkeleton", () => {
  it("tells a screen reader the page is loading and hides the blocks", () => {
    const out = html(h(PageSkeleton));
    expect(out).toContain('role="status"');
    expect(out).toContain('<span class="sr-only">Loading…</span>');
    expect(out).toContain('aria-hidden="true"');
  });

  it("draws the filter row, the cards and the rows asked for", () => {
    const out = html(h(PageSkeleton, { filters: 6, cards: 2, rows: 3 }));
    expect(count(out, "at-filters")).toBe(1);
    expect(count(out, "cx-skel h-11")).toBe(6);
    expect(count(out, "cx-skel-card")).toBe(2);
    expect(count(out, "cx-skel h-9")).toBe(6);
  });

  it("leaves out the filter row when there are no filters", () => {
    expect(html(h(PageSkeleton))).not.toContain("at-filters");
  });
});
