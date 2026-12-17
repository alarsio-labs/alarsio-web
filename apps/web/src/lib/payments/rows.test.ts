import { describe, expect, it } from "vitest";
import { isPartyRow, isPaymentRow } from "./rows";

const row = {
  id: "d1", site_id: "s1", party_id: "p1", amount_paise: 50000, note: null,
  status: "pending", requested_at: "2026-12-17T08:00:00Z", reviewed_at: null, reason: null,
};

describe("isPaymentRow", () => {
  it("accepts a row as the database returns it", () => {
    expect(isPaymentRow(row)).toBe(true);
    expect(isPaymentRow({ ...row, status: "declined", reason: "No", reviewed_at: "2026-12-17T09:00:00Z" })).toBe(true);
  });

  it.each([
    [{ status: "approved" }],
    [{ amount_paise: "500" }],
    [{ amount_paise: 1.5 }],
    [{ note: 5 }],
    [{ id: undefined }],
  ])("refuses a row with %j", (over) => {
    expect(isPaymentRow({ ...row, ...over })).toBe(false);
  });

  it("refuses what is not an object", () => {
    expect(isPaymentRow(null)).toBe(false);
    expect(isPaymentRow("row")).toBe(false);
  });
});

describe("isPartyRow", () => {
  it("needs an id and a name", () => {
    expect(isPartyRow({ id: "p1", name: "Sharma" })).toBe(true);
    expect(isPartyRow({ id: "p1" })).toBe(false);
  });
});
