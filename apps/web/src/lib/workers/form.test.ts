import { describe, expect, it } from "vitest";
import { formText, parseDate, parseRate, rateDateWindow, searchTerm, statusFilter, workerErrorCode, workerFields } from "./form";

const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

describe("formText", () => {
  it("trims, and gives an empty string when absent", () => {
    expect(formText(fd({ a: "  x " }), "a", 5)).toBe("x");
    expect(formText(fd({}), "a", 5)).toBe("");
  });

  it("refuses over-long input instead of cutting it short", () => {
    expect(formText(fd({ a: "x".repeat(41) }), "a", 40)).toBeNull();
  });
});

describe("workerFields", () => {
  const ok = { full_name: "Ravi", trade: "mason", pay_type: "Daily", phone: " 98765 43210 " };

  it("reads a valid worker, lowercasing pay type and trimming the phone", () => {
    expect(workerFields(fd(ok))).toEqual({ full_name: "Ravi", trade: "mason", pay_type: "daily", phone: "98765 43210" });
  });

  it("refuses a missing name, a pay type outside the list, and a phone over 20", () => {
    expect(workerFields(fd({ ...ok, full_name: "" }))).toBeNull();
    expect(workerFields(fd({ ...ok, pay_type: "monthly" }))).toBeNull();
    expect(workerFields(fd({ ...ok, phone: "1".repeat(21) }))).toBeNull();
  });

  it("refuses a blank or missing phone: it is required", () => {
    expect(workerFields(fd({ ...ok, phone: "" }))).toBeNull();
    expect(workerFields(fd({ ...ok, phone: "   " }))).toBeNull();
    expect(workerFields(fd({ full_name: "Ravi", trade: "mason", pay_type: "daily" }))).toBeNull();
  });
});

describe("statusFilter", () => {
  it("accepts only the two real statuses", () => {
    expect(statusFilter("active")).toBe("active");
    expect(statusFilter("inactive")).toBe("inactive");
  });

  it("means all for anything else", () => {
    for (const v of ["", "all", "ACTIVE", "active,inactive", ["active"], undefined]) expect(statusFilter(v)).toBe("");
  });
});

describe("searchTerm", () => {
  it("keeps names, codes and phone digits", () => {
    expect(searchTerm("  Ravi Kumar ")).toBe("Ravi Kumar");
    expect(searchTerm("W-010")).toBe("W-010");
    expect(searchTerm("+91 98765")).toBe("+91 98765");
    expect(searchTerm("रवि")).toBe("रवि");
  });

  it("drops characters that would change the filter, and long input", () => {
    expect(searchTerm("a,b)(%_*\\.x")).toBe("abx");
    expect(searchTerm("x".repeat(60))).toHaveLength(40);
  });

  it("is empty for anything that is not text", () => {
    expect(searchTerm(undefined)).toBe("");
    expect(searchTerm(["a"])).toBe("");
    expect(searchTerm("%%")).toBe("");
  });
});

describe("parseRate", () => {
  it("accepts rupees with up to two decimals, up to ₹1,00,000", () => {
    expect(parseRate("650")).toBe(650);
    expect(parseRate("650.75")).toBe(650.75);
    expect(parseRate("100000")).toBe(100000);
  });

  it("refuses zero, over the ceiling, three decimals and junk", () => {
    for (const bad of ["0", "0.00", "-5", "100000.01", "9999999999.99", "1.234", "", "abc", "1e3", " 5"]) {
      expect(parseRate(bad)).toBeNull();
    }
  });
});

describe("parseDate", () => {
  const w = rateDateWindow("2026-10-19");

  it("builds a window 60 days back and a year ahead", () => {
    expect(w).toEqual({ min: "2026-08-20", max: "2027-10-19" });
  });

  it("accepts a real date inside the window", () => {
    expect(parseDate("2026-10-19", w)).toBe("2026-10-19");
    expect(parseDate("2026-08-20", w)).toBe("2026-08-20");
    expect(parseDate("2028-02-29")).toBe("2028-02-29");
  });

  it("refuses an impossible date, another format, or a date outside the window", () => {
    for (const bad of ["2026-02-30", "18-10-2026", "2026-1-5", ""]) expect(parseDate(bad)).toBeNull();
    expect(parseDate("2026-08-19", w)).toBeNull();
    expect(parseDate("1900-01-01", w)).toBeNull();
    expect(parseDate("2027-10-20", w)).toBeNull();
  });
});

describe("workerErrorCode", () => {
  it("maps database errors to fixed message codes", () => {
    expect(workerErrorCode("23505")).toBe("worker_code_taken");
    expect(workerErrorCode("23514")).toBe("worker_invalid");
    expect(workerErrorCode("42501")).toBe("not_permitted");
    expect(workerErrorCode("55000")).toBe("pay_type_locked");
    expect(workerErrorCode(undefined)).toBe("generic");
  });
});
