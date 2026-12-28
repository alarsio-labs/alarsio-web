import { describe, expect, it } from "vitest";
import { requestErrorCode, toRequestRow } from "./requests";

const row = {
  id: "r1",
  material_id: "m1",
  quantity: 40,
  note: "For the slab",
  status: "pending",
  requested_at: "2026-11-29T09:00:00Z",
  reason: null
};

describe("toRequestRow", () => {
  it("keeps a good row as it is", () => {
    expect(toRequestRow(row)).toEqual(row);
  });

  it("reads a quantity that PostgREST sends as text", () => {
    expect(toRequestRow({ ...row, quantity: "12.500" })?.quantity).toBe(12.5);
  });

  it("accepts every status and a rejection with its reason", () => {
    for (const status of ["pending", "approved", "rejected"]) expect(toRequestRow({ ...row, status })).not.toBeNull();
    expect(toRequestRow({ ...row, status: "rejected", reason: "Too much" })?.reason).toBe("Too much");
  });

  it("refuses anything that is not a request row", () => {
    const bad = [
      null,
      "x",
      {},
      { ...row, id: 5 },
      { ...row, material_id: null },
      { ...row, requested_at: 1 },
      { ...row, quantity: "abc" },
      { ...row, quantity: null },
      { ...row, status: "done" },
      { ...row, note: 3 },
      { ...row, reason: 3 }
    ];
    for (const value of bad) expect(toRequestRow(value)).toBeNull();
  });
});

describe("requestErrorCode", () => {
  it("gives a fixed code for each answer the function can give, and generic for the rest", () => {
    expect(requestErrorCode("42501")).toBe("request_forbidden");
    expect(requestErrorCode("22023")).toBe("request_reason");
    expect(requestErrorCode("55000")).toBe("request_final");
    expect(requestErrorCode("PS411")).toBe("module_off");
    expect(requestErrorCode("XX000")).toBe("generic");
    expect(requestErrorCode(undefined)).toBe("generic");
  });
});
