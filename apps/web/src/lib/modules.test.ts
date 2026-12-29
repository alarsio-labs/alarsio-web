import { describe, expect, it } from "vitest";
import { isAddOn, modulesOn } from "./modules";

describe("isAddOn", () => {
  it("takes a built add-on, and never a core or unbuilt module", () => {
    expect(isAddOn("material_requests")).toBe(true);
    for (const v of ["attendance", "materials", "equipment", "", null, undefined, 1]) expect(isAddOn(v)).toBe(false);
  });
});

describe("modulesOn", () => {
  it("is empty when no switch was ever set", () => {
    expect([...modulesOn([])]).toEqual([]);
  });

  it("holds only the ones that are on, and skips an unknown one", () => {
    expect([...modulesOn([{ module: "material_requests", enabled: true }, { module: "equipment", enabled: true }])]).toEqual(["material_requests"]);
    expect([...modulesOn([{ module: "material_requests", enabled: false }])]).toEqual([]);
  });
});
