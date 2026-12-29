import { describe, expect, it } from "vitest";
import { optionalText, requiredText, rupeesToPaise, shownQuantity, subcontractorErrorCode, sumBalances, workQuantity } from "./subcontractors";

describe("what the office typed", () => {
  it("trims text and keeps it within the column", () => {
    expect(requiredText("  Ravi  ", 100)).toBe("Ravi");
    expect(requiredText("   ", 100)).toBeNull();
    expect(requiredText("abc", 2)).toBeNull();
    expect(optionalText("  ", 20)).toBeNull();
    expect(optionalText("abc", 2)).toBeUndefined();
  });

  it("takes a quantity above zero with up to three decimals", () => {
    expect(workQuantity("100.125")).toBe(100.125);
    for (const v of ["0", "-1", "1.2345", "1e3", "", null]) expect(workQuantity(v)).toBeNull();
  });

  it("turns rupees into whole paise", () => {
    expect(rupeesToPaise("500.5")).toBe(50050);
    for (const v of ["0", "-1", "1.005", "100000000", ""]) expect(rupeesToPaise(v)).toBeNull();
  });
});

describe("what the views return", () => {
  it("adds the sites of one balance", () => {
    const site = { billed_paise: 1000, paid_paise: 400, balance_paise: 600 };
    expect(sumBalances([site, site])).toEqual({ billed_paise: 2000, paid_paise: 800, balance_paise: 1200 });
  });

  it("drops the trailing zeros of a quantity", () => {
    expect(shownQuantity(Number("110.000"))).toBe("110");
    expect(shownQuantity(2.5)).toBe("2.5");
  });

  it("names a refusal", () => {
    expect(subcontractorErrorCode("PS411")).toBe("subcontractor_off");
    expect(subcontractorErrorCode("XX000")).toBe("generic");
  });
});
