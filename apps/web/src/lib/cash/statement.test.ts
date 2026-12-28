import { describe, expect, it } from "vitest";
import { bookBalance, statementRows, statementTotals, totalsByType, type AdvanceLine, type CashEntry } from "./statement";

const entry = (id: string, over: Partial<CashEntry> = {}): CashEntry => ({
  id,
  entry_date: "2026-12-01",
  category: "food",
  amount_paise: 100,
  note: null,
  reverses_id: null,
  source: "site",
  recorded_by: "u1",
  ...over
});
const advance = (id: string, over: Partial<AdvanceLine> = {}): AdvanceLine => ({
  id,
  worker_id: "w1",
  paid_on: "2026-12-01",
  amount_paise: 200,
  note: null,
  reverses_id: null,
  recorded_by: "u1",
  ...over
});
const names = { entry: new Map([["paid", "Sharma Traders"]]), worker: new Map([["w1", "Ramesh"]]) };

const entries = [
  entry("in", { category: "received", amount_paise: 10000 }),
  entry("spent", { amount_paise: 1500 }),
  entry("office", { category: "material", amount_paise: 7000, source: "office" }),
  entry("paid", { category: "material", amount_paise: 3000, entry_date: "2026-12-02" }),
  entry("undo", { category: "material", amount_paise: 3000, reverses_id: "paid", entry_date: "2026-12-02" })
];
const advances = [advance("a1", { amount_paise: 2000 }), advance("a2"), advance("a2x", { reverses_id: "a2" })];
const rows = statementRows(entries, advances, names);
const byId = new Map(rows.map((r) => [r.id, r]));

describe("statementRows", () => {
  it("puts an office entry on both sides", () => {
    expect(byId.get("office")).toMatchObject({ credit: 7000, debit: 7000, source: "office" });
  });

  it("shows a cancellation as a negative row under the same name", () => {
    expect(byId.get("undo")).toMatchObject({ debit: -3000, cancellation: true, name: "Sharma Traders", entryId: "paid" });
    expect(byId.get("paid")).toMatchObject({ debit: 3000, cancelled: true });
    expect(byId.get("a2x")).toMatchObject({ debit: -200, name: "Ramesh", type: "advance" });
  });

  it("lists the newest day first", () => {
    expect(rows.slice(0, 2).map((r) => r.id)).toEqual(["paid", "undo"]);
  });

  it("balances to the cash book: received less site spend and advances", () => {
    const totals = statementTotals(rows);
    expect(totals).toEqual({ credit: 17000, debit: 10500 });
    // What cash_book_totals holds for these rows: it leaves office entries out.
    expect(totals.credit - totals.debit).toBe(bookBalance([{ in_paise: 10000, out_paise: 1500, advances_paise: 2000 }]));
  });

  it("totals each type that has a row", () => {
    expect(totalsByType(rows)).toEqual([
      { type: "received", amount: 10000 },
      { type: "material", amount: 7000 },
      { type: "food", amount: 1500 },
      { type: "advance", amount: 2000 }
    ]);
  });
});
