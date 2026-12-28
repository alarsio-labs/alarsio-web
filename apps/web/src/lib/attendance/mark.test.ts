import { describe, expect, it } from "vitest";
import { filterMarkRows, parseMarkDate, parseMarkFilter, shiftDate, type MarkRow } from "./mark";

const row = (over: Partial<MarkRow>): MarkRow => ({
  workerId: "w",
  name: "Ravi",
  code: "W-001",
  fatherName: "Mohan",
  contractorName: null,
  status: null,
  overtimeHours: 0,
  ...over
});

const rows = [
  row({ workerId: "1" }),
  row({ workerId: "2", name: "Sita", code: "W-002", fatherName: "Gopal", status: "present" }),
  row({ workerId: "3", name: "Arun", code: "W-003", fatherName: null, status: "half_day" }),
  row({ workerId: "4", name: "Bela", code: "W-004", status: "leave" }),
  row({ workerId: "5", name: "Kiran", code: "W-005", status: "absent" })
];
const ids = (list: MarkRow[]) => list.map((r) => r.workerId);

describe("mark attendance", () => {
  it("filters by mark", () => {
    expect(ids(filterMarkRows(rows, "all", ""))).toEqual(["1", "2", "3", "4", "5"]);
    expect(ids(filterMarkRows(rows, "not_marked", ""))).toEqual(["1"]);
    expect(ids(filterMarkRows(rows, "present", ""))).toEqual(["2", "3"]);
    expect(ids(filterMarkRows(rows, "leave", ""))).toEqual(["4"]);
  });

  it("searches name, worker ID and father's name", () => {
    expect(ids(filterMarkRows(rows, "all", "sita"))).toEqual(["2"]);
    expect(ids(filterMarkRows(rows, "all", "W-003"))).toEqual(["3"]);
    expect(ids(filterMarkRows(rows, "all", "gopal"))).toEqual(["2"]);
    expect(ids(filterMarkRows(rows, "present", "mohan"))).toEqual([]);
  });

  it("accepts only real dates up to today", () => {
    expect(parseMarkDate("2026-12-01", "2026-12-28")).toBe("2026-12-01");
    for (const bad of ["2026-12-29", "2026-02-30", "x", undefined]) expect(parseMarkDate(bad, "2026-12-28")).toBe("2026-12-28");
    expect(shiftDate("2026-12-31", 1)).toBe("2027-01-01");
    expect(parseMarkFilter("nope")).toBe("all");
  });
});
