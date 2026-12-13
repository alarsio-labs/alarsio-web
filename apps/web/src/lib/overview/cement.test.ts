import { describe, expect, it } from "vitest";
import { cementBySite, cementRows } from "./cement";

const raw = (site_id: string, material_id: string, name: string, balance: number | string) => ({
  material_id, site_id, name, unit: "bag", low_stock_threshold: null, balance, transaction_count: 1, last_movement_on: "2026-12-12"
});
const sites = [
  { id: "s2", name: "Worli", status: "active" },
  { id: "s1", name: "Baner", status: "active" },
  { id: "s3", name: "Quiet", status: "active" }
];

describe("cementRows", () => {
  it("reads numerics sent as strings, and an empty list", () => {
    expect(cementRows([raw("s1", "m1", "Cement", "120.500")])?.[0]?.balance).toBe(120.5);
    expect(cementRows([])).toEqual([]);
  });

  it("is null when the data is not a list or one row cannot be read", () => {
    expect(cementRows(null)).toBeNull();
    expect(cementRows([raw("s1", "m1", "Cement", 5), { site_id: "s1" }])).toBeNull();
    expect(cementRows([raw("s1", "m1", "Cement", "x")])).toBeNull();
  });
});

describe("cementBySite", () => {
  it("is empty when no site has a cement material", () => {
    expect(cementBySite(sites, [])).toEqual([]);
  });

  it("groups lines per site, sites and lines in name order, and skips a site with none", () => {
    const rows = cementRows([
      raw("s2", "m3", "Cement OPC", 40),
      raw("s1", "m2", "White cement", 5),
      raw("s1", "m1", "Cement PPC", -3)
    ]) ?? [];
    const out = cementBySite(sites, rows);
    expect(out.map((s) => s.siteName)).toEqual(["Baner", "Worli"]);
    expect(out[0]?.lines.map((l) => l.name)).toEqual(["Cement PPC", "White cement"]);
  });

  it("drops a row for a site that is not in the list", () => {
    expect(cementBySite(sites, cementRows([raw("other", "m1", "Cement", 1)]) ?? [])).toEqual([]);
  });
});
