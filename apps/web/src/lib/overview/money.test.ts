import { describe, expect, it } from "vitest";
import { isBalanceRow, isWaitingRow, owedBySite, waitingTotal } from "./money";

const bal = (site_id: string, balance_paise: number) => ({ site_id, balance_paise });
const sites = [
  { id: "s1", name: "Baner", status: "active" },
  { id: "s2", name: "Worli", status: "active" },
  { id: "s3", name: "Quiet", status: "active" }
];

describe("isWaitingRow", () => {
  it("needs a whole-paise amount", () => {
    expect(isWaitingRow({ amount_paise: 50000 })).toBe(true);
    expect(isWaitingRow({ amount_paise: "500" })).toBe(false);
    expect(isWaitingRow({ amount_paise: 1.5 })).toBe(false);
    expect(isWaitingRow({})).toBe(false);
    expect(isWaitingRow(null)).toBe(false);
  });
});

describe("isBalanceRow", () => {
  it("needs a site and a whole-paise balance, which may be below zero", () => {
    expect(isBalanceRow(bal("s1", 100))).toBe(true);
    expect(isBalanceRow(bal("s1", -100))).toBe(true);
    expect(isBalanceRow({ balance_paise: 100 })).toBe(false);
    expect(isBalanceRow({ site_id: "s1", balance_paise: "100" })).toBe(false);
    expect(isBalanceRow(undefined)).toBe(false);
  });
});

describe("waitingTotal", () => {
  it("is zero with no requests", () => {
    expect(waitingTotal([])).toEqual({ count: 0, totalPaise: 0 });
  });

  it("counts every request and adds up the amounts", () => {
    expect(waitingTotal([{ amount_paise: 50000 }, { amount_paise: 25050 }])).toEqual({ count: 2, totalPaise: 75050 });
  });
});

describe("owedBySite", () => {
  it("is zero and empty with no balances", () => {
    expect(owedBySite(sites, [])).toEqual({ totalPaise: 0, sites: [] });
  });

  it("adds the parties of a site, most owed first, and leaves out a site that owes nothing", () => {
    const out = owedBySite(sites, [bal("s1", 100000), bal("s2", 300000), bal("s1", 250000)]);

    expect(out.sites.map((s) => [s.siteName, s.owedPaise])).toEqual([["Baner", 350000], ["Worli", 300000]]);
    expect(out.totalPaise).toBe(650000);
  });

  it("does not set a party paid ahead against what another party is owed", () => {
    const out = owedBySite(sites, [bal("s1", 100000), bal("s1", -40000), bal("s2", -500)]);

    expect(out).toEqual({ totalPaise: 100000, sites: [{ siteId: "s1", siteName: "Baner", owedPaise: 100000 }] });
  });

  it("drops a row for a site not in the list, so the total matches the rows", () => {
    expect(owedBySite(sites, [bal("s9", 999999), bal("s1", 100)])).toEqual({
      totalPaise: 100,
      sites: [{ siteId: "s1", siteName: "Baner", owedPaise: 100 }]
    });
  });

  it("breaks a tie by site name", () => {
    expect(owedBySite(sites, [bal("s2", 500), bal("s1", 500)]).sites.map((s) => s.siteName)).toEqual(["Baner", "Worli"]);
  });
});
