import { describe, expect, it } from "vitest";
import { isOvertimeRow, overtimeBySite } from "./overtime";

describe("overtimeBySite", () => {
  it("adds hours per site without floating point drift", () => {
    const rows = [
      { site_id: "s1", overtime_hours: 0.1 },
      { site_id: "s1", overtime_hours: 0.2 },
      { site_id: "s2", overtime_hours: 2 }
    ];
    expect([...overtimeBySite(rows)]).toEqual([["s1", 0.3], ["s2", 2]]);
  });

  it("refuses a row it cannot read", () => {
    expect(isOvertimeRow({ site_id: "s1", overtime_hours: 1.5 })).toBe(true);
    expect(isOvertimeRow({ site_id: "s1", overtime_hours: null })).toBe(false);
    expect(isOvertimeRow({ overtime_hours: 1 })).toBe(false);
  });
});
