import { describe, expect, it } from "vitest";
import { groupByParent, parseDestination, subItemName, voucherErrorCode } from "./vouchers";

const row = (material_id: string) => ({ material_id });
const yes = (s: string) => s === "x";

describe("materials extras", () => {
  it("puts sub-items after their parent, and keeps an orphan in place", () => {
    const rows = ["a12", "sand", "steel", "a8"].map(row);
    const parents = new Map([["a12", "steel"], ["a8", "steel"], ["sand", "hidden"]]);
    expect(groupByParent(rows, parents).map((r) => r.material_id)).toEqual(["sand", "steel", "a12", "a8"]);
  });

  it("names a sub-item in full once", () => {
    expect(subItemName("Steel", "12 mm")).toBe("Steel 12 mm");
    expect(subItemName("Steel", "steel 8 mm")).toBe("steel 8 mm");
  });

  it("reads a destination and refuses anything else", () => {
    expect(parseDestination("m:x", yes)).toEqual({ p_to_material_id: "x" });
    expect(parseDestination("p:x", yes)).toEqual({ p_party_id: "x" });
    expect(parseDestination("q:x", yes)).toBeNull();
    expect(parseDestination("m:y", yes)).toBeNull();
  });

  it("maps the database answers", () => {
    expect(voucherErrorCode("42501")).toBe("voucher_forbidden");
    expect(voucherErrorCode("23505")).toBe("voucher_done");
    expect(voucherErrorCode("XX000")).toBe("generic");
  });
});
