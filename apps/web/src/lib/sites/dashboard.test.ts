import { describe, expect, it } from "vitest";
import { cashBalance, dprToday, presentToday, requestCount, usedToday } from "./dashboard";

const read = (data: unknown) => ({ data, error: null });
const failed = { data: null, error: { message: "boom" } };
const site = { id: "s1", name: "Baner", status: "active", approval_status: "approved" };

describe("site dashboard numbers", () => {
  it("counts present and half day, and tells an unmarked day apart", () => {
    expect(presentToday(read([{ status: "present" }, { status: "half_day" }, { status: "absent" }]))).toEqual({ present: 2, marked: 3 });
    expect(presentToday(read([]))).toEqual({ present: 0, marked: 0 });
  });

  it("balances the cash book and adds request counts", () => {
    expect(cashBalance(read([{ in_paise: 1000, out_paise: 200, advances_paise: 300 }]))).toBe(500);
    expect(requestCount(read([{ requests: 2 }]))).toBe(2);
    expect(requestCount(read([]))).toBe(0);
  });

  it("gives null, never zero, for a failed or unreadable read", () => {
    for (const fn of [presentToday, cashBalance, requestCount, usedToday]) {
      expect(fn(failed)).toBeNull();
      expect(fn(read([{ wrong: true }]))).toBeNull();
    }
    expect(dprToday(site, failed, read([]))).toBeNull();
    expect(dprToday(site, read([]), failed)).toBeNull();
  });

  it("owes a report only when work is open", () => {
    expect(dprToday(site, read([]), read([]))).toEqual({ state: "none", items: [] });
    expect(dprToday(site, read([{ status: "reviewed" }]), read([]))?.state).toBe("reviewed");
  });
});
