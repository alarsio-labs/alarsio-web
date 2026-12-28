import { describe, expect, it } from "vitest";
import { lowStockNames } from "./low-stock";

describe("lowStockNames", () => {
  const sites = new Map([["s1", "Site 1"]]);

  it("names each material with its site", () => {
    expect(lowStockNames([{ name: "Cement", site_id: "s1" }, { name: "Sand", site_id: "gone" }], sites)).toEqual({ names: "Cement (Site 1), Sand", more: 0 });
  });

  it("cuts a long list and counts the rest, skipping bad rows", () => {
    const rows = [{ name: "A", site_id: "s1" }, null, { name: "B", site_id: "s1" }];
    expect(lowStockNames(rows, sites, 1)).toEqual({ names: "A (Site 1)", more: 1 });
  });
});
