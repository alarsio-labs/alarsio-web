import { describe, expect, it } from "vitest";
import { filterPeriods } from "./list";
import type { Period } from "./read";

const period = (id: string, start: string, end: string, status: Period["status"]): Period => ({
  id,
  org_id: "o",
  period_type: "week",
  start_date: start,
  end_date: end,
  status,
  calculated_at: null,
  locked_at: null
});
const periods = [period("a", "2026-12-07", "2026-12-13", "locked"), period("b", "2026-12-14", "2026-12-20", "draft")];
const none = { from: "", to: "", person: "", q: "" };
const ids = (filters: Partial<typeof none>) => filterPeriods(periods, { ...none, ...filters }, (p) => p.status).map((p) => p.id);

describe("filterPeriods", () => {
  it("keeps every period without filters", () => {
    expect(ids({})).toEqual(["a", "b"]);
  });

  it("keeps a period that overlaps the range, even by one day", () => {
    expect(ids({ from: "2026-12-13", to: "2026-12-13" })).toEqual(["a"]);
    expect(ids({ from: "2026-12-14" })).toEqual(["b"]);
    expect(ids({ to: "2026-12-06" })).toEqual([]);
  });

  it("searches the words given", () => {
    expect(ids({ q: "draft" })).toEqual(["b"]);
  });
});
