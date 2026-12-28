import { describe, expect, it } from "vitest";
import { companyMoney, HEAD_LIMIT } from "./company-money";

const sites = [
  { id: "s1", name: "Baner", status: "active" },
  { id: "s2", name: "Worli", status: "active" }
];
const row = (site_id: string, head: string, paise: number, source = "site") => ({ site_id, head, paise, source });
const read = (data: unknown) => ({ data, error: null });

describe("companyMoney", () => {
  it("matches the statement: office money is both sides, received is credit", () => {
    const money = companyMoney(sites, read([
      row("s1", "received", 500000),
      row("s1", "food", 10000),
      row("s1", "material", 70000, "office"),
      row("s1", "advance", 20000),
      row("gone", "food", 999)
    ]));
    expect(money?.sites).toEqual([{ siteId: "s1", siteName: "Baner", credit: 570000, debit: 100000, net: 470000 }]);
    expect(money?.total).toEqual({ credit: 570000, debit: 100000, net: 470000 });
    expect(money?.heads).toEqual([
      { head: "material", paise: 70000 },
      { head: "food", paise: 10000 },
      { head: "advance", paise: 20000 }
    ]);
  });

  it("is empty with no money, and null when it cannot be totalled", () => {
    expect(companyMoney(sites, read([]))?.sites).toEqual([]);
    expect(companyMoney(sites, { data: null, error: { message: "no view" } })).toBeNull();
    // Any name is a head now: the owner adds their own (ADR-092).
    expect(companyMoney(sites, read([row("s1", "diesel", 1)]))?.heads).toEqual([{ head: "diesel", paise: 1 }]);
    expect(companyMoney(sites, read(Array.from({ length: HEAD_LIMIT }, () => row("s1", "food", 1))))).toBeNull();
  });
});
