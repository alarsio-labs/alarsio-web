import { describe, expect, it } from "vitest";
import { monthRange, partyStatement, readTab, sumPartyBalances, workerLedger, type PartyLine } from "./ledger";

describe("workerLedger", () => {
  it("adds the months oldest first with a running balance", () => {
    const { months, total } = workerLedger([
      { month: "2026-12-01", working_days: 2, earned_paise: 100000, paid_paise: 130000, no_rate_days: 1 },
      { month: "2026-11-01", working_days: 1.5, earned_paise: 75000, paid_paise: 20000, no_rate_days: 0 }
    ]);
    expect(months.map((m) => [m.month, m.balance_paise])).toEqual([["2026-11-01", 55000], ["2026-12-01", 25000]]);
    expect(total).toEqual({ days: 3.5, earned: 175000, paid: 150000, balance: 25000, noRate: 1 });
  });

  it("keeps the days of a user whose amounts are hidden", () => {
    const { total } = workerLedger([{ month: "2026-12-01", working_days: 3, earned_paise: null, paid_paise: null, no_rate_days: 0 }]);
    expect(total).toMatchObject({ days: 3, earned: 0, paid: 0 });
  });
});

describe("partyStatement", () => {
  const line = (id: string, kind: PartyLine["kind"], amount: number, day: string, reverses: string | null = null): PartyLine => ({
    id, site_id: "s", entry_date: day, created_at: `${day}T10:00:00Z`, kind, amount_paise: amount, note: null, reverses_id: reverses
  });

  it("ends on the same balance as the party_balances rows", () => {
    const out = partyStatement([
      line("p", "payment", 3000, "2026-12-03"),
      line("b", "bill", 10000, "2026-12-01"),
      line("x", "bill", 500, "2026-12-02"),
      line("r", "bill", 500, "2026-12-02", "x")
    ]);
    expect(out.at(-1)?.balance).toBe(sumPartyBalances([{ credit_paise: 10000, debit_paise: 3000, balance_paise: 7000 }]).balance_paise);
    expect(out.find((l) => l.id === "x")?.cancelled).toBe(true);
    expect(out.find((l) => l.id === "r")).toMatchObject({ cancellation: true, credit: -500 });
  });

  it("sums no rows to zero, as for a site the user cannot see", () => {
    expect(sumPartyBalances([])).toEqual({ credit_paise: 0, debit_paise: 0, balance_paise: 0 });
  });
});

describe("monthRange and readTab", () => {
  it("uses the month asked for, else today's", () => {
    expect(monthRange("2028-02", "2026-12-28")).toEqual({ month: "2028-02", from: "2028-02-01", to: "2028-02-29" });
    expect(monthRange("2026-13", "2026-12-28").month).toBe("2026-12");
  });

  it("never opens a tab the role does not have", () => {
    expect(readTab("ledger", ["details", "attendance"])).toBe("details");
    expect(readTab("attendance", ["details", "attendance"])).toBe("attendance");
  });
});
