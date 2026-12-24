import { describe, expect, it } from "vitest";
import type { WorkProgressRow } from "../work/rows";
import { dprSites } from "./dpr";

const site = (id: string, status = "active", approval_status = "approved") => ({ id, name: id, status, approval_status });
const item = (site_id: string, done = 996, behind = true): WorkProgressRow => ({
  id: `w-${site_id}`,
  site_id,
  name: "Plaster",
  unit: "sqm",
  target_quantity: 1000,
  start_date: "2026-12-01",
  end_date: "2026-12-31",
  closed: false,
  done_quantity: done,
  daily_quantity_needed: 1,
  behind
});

describe("dprSites", () => {
  it("counts only active, approved sites that have running work", () => {
    const sites = [site("ok"), site("idle"), site("paused", "paused"), site("pending", "active", "pending")];
    const items = [item("ok"), item("paused"), item("pending")];
    expect(dprSites(sites, items, new Set()).map((s) => s.siteId)).toEqual(["ok"]);
  });

  it("marks a site filled only when it has a report today, with % rounded down", () => {
    expect(dprSites([site("a"), site("b")], [item("a"), item("b", 0, false)], new Set(["a"]))).toEqual([
      { siteId: "a", siteName: "a", filled: true, items: [{ id: "w-a", name: "Plaster", percent: 99, behind: true }] },
      { siteId: "b", siteName: "b", filled: false, items: [{ id: "w-b", name: "Plaster", percent: 0, behind: false }] }
    ]);
  });
});
