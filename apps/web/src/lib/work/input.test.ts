import { describe, expect, it } from "vitest";
import { cleanUnit, cleanWorkItem } from "./input";
import { percentDone, quantitiesOf } from "./rows";

const good = { name: " Brickwork ", target: "1200.5", start: "2026-12-01", end: "2026-12-31" };

describe("cleanWorkItem", () => {
  it("trims and converts what was typed", () => {
    expect(cleanWorkItem(good)).toEqual({
      ok: true,
      value: { name: "Brickwork", target_quantity: 1200.5, start_date: "2026-12-01", end_date: "2026-12-31" }
    });
  });

  it.each([
    [{ name: "  " }, "work_name"],
    [{ name: "x".repeat(121) }, "work_name"],
    [{ target: "0" }, "work_target"],
    [{ target: "-4" }, "work_target"],
    [{ target: "1.2345" }, "work_target"],
    [{ end: "2026-11-30" }, "work_dates"],
    [{ start: "2026-02-30" }, "work_dates"]
  ])("refuses %o", (change, code) => {
    expect(cleanWorkItem({ ...good, ...change })).toEqual({ ok: false, code });
  });

  it("wants a unit of 1 to 20 characters", () => {
    expect(cleanUnit(" sqft ")).toEqual({ ok: true, value: "sqft" });
    expect(cleanUnit("")).toEqual({ ok: false, code: "work_unit" });
  });
});

describe("progress", () => {
  it("never rounds up to finished", () => {
    expect(percentDone(996, 1000)).toBe(99);
  });

  it("does not lose a point to floating point", () => {
    expect(percentDone(29, 100)).toBe(29);
    expect(percentDone(57, 100)).toBe(57);
    expect(percentDone(58, 100)).toBe(58);
    expect(percentDone(0.3, 1)).toBe(30);
  });

  it("reads only numbers from a report's quantities", () => {
    expect(quantitiesOf({ a: 2, b: "3" })).toEqual({ a: 2 });
    expect(quantitiesOf(null)).toEqual({});
  });
});
