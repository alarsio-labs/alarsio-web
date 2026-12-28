import { describe, expect, it } from "vitest";
import { cleanExpenseInput, headText } from "./expense";

const now = new Date("2026-12-28T06:00:00Z");
const raw = { head: "water", source: "site", amount: "60", quantity: "", rate: "", paidOn: "2026-12-28", note: "" };

describe("cleanExpenseInput", () => {
  it("takes an amount", () => {
    expect(cleanExpenseInput(raw, now)).toMatchObject({ ok: true, value: { amountPaise: 6000, quantity: null, ratePaise: null } });
  });
  it("works the amount out from quantity and rate, in whole paise", () => {
    expect(cleanExpenseInput({ ...raw, amount: "", quantity: "2.5", rate: "10.01", source: "office" }, now)).toMatchObject({
      ok: true,
      value: { amountPaise: 2503, quantity: 2.5, ratePaise: 1001, source: "office" }
    });
  });
  it("refuses a quantity without a rate, and no head", () => {
    expect(cleanExpenseInput({ ...raw, quantity: "3" }, now)).toEqual({ ok: false, code: "expense_quantity" });
    expect(cleanExpenseInput({ ...raw, head: " " }, now)).toEqual({ ok: false, code: "expense_rule" });
  });
});

describe("headText", () => {
  it("translates the default heads and cash types, and keeps a custom one", () => {
    expect(headText("en", "water")).toBe("Water");
    expect(headText("en", "advance")).toBe("Advance");
    expect(headText("en", "Diesel can")).toBe("Diesel can");
  });
});
