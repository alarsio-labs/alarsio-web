import { describe, expect, it } from "vitest";
import { isOverdue, itemName, sortOut, storeErrorCode, wholeNumber, type OutRow } from "./store";

const out = (issue_id: string, issued_on: string, due_on: string | null): OutRow => ({ issue_id, site_id: "s", item_name: "Drill", holder_name: "Ramesh", issued_on, due_on, out_quantity: 1 });

describe("store", () => {
  it("accepts whole numbers in range only", () => {
    expect(wholeNumber(" 12 ", 0)).toBe(12);
    expect(wholeNumber("-2", -100000)).toBe(-2);
    expect(wholeNumber("-2", 0)).toBeNull();
    expect(wholeNumber("1.5", 0)).toBeNull();
    expect(wholeNumber("", 0)).toBeNull();
  });

  it("needs an item name", () => {
    expect(itemName("  Drill ")).toBe("Drill");
    expect(itemName("  ")).toBeNull();
    expect(itemName("x".repeat(81))).toBeNull();
  });

  it("is overdue only after the due date, and lists overdue first", () => {
    expect(isOverdue({ due_on: "2026-12-28" }, "2026-12-28")).toBe(false);
    expect(isOverdue({ due_on: "2026-12-27" }, "2026-12-28")).toBe(true);
    expect(isOverdue({ due_on: null }, "2026-12-28")).toBe(false);
    const sorted = sortOut([out("a", "2026-12-01", null), out("b", "2026-12-20", "2026-12-25")], "2026-12-28");
    expect(sorted.map((r) => r.issue_id)).toEqual(["b", "a"]);
  });

  it("names the refusals", () => {
    expect(storeErrorCode("PS411")).toBe("store_off");
    expect(storeErrorCode("23505")).toBe("store_duplicate");
    expect(storeErrorCode(undefined)).toBe("generic");
  });
});
