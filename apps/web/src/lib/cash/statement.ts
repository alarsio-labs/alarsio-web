// The site cash statement (issue #471): the cash book and the advances of one site as one list.
// Pure functions, shared by the page, its Excel file and the tests.

export const CASH_TYPES = ["received", "wages", "material", "transport", "food", "other", "advance"] as const;
export type CashType = (typeof CASH_TYPES)[number];
export const isCashType = (v: unknown): v is CashType => CASH_TYPES.some((t) => t === v);

export type CashEntry = {
  id: string;
  entry_date: string;
  category: Exclude<CashType, "advance">;
  amount_paise: number;
  note: string | null;
  reverses_id: string | null;
  source: "office" | "site";
  recorded_by: string;
  /** Set for an expense (ADR-092). */
  head?: string | null;
  quantity?: number | null;
  rate_paise?: number | null;
};

export type AdvanceLine = {
  id: string;
  worker_id: string;
  paid_on: string;
  amount_paise: number;
  note: string | null;
  reverses_id: string | null;
  recorded_by: string;
};

export type StatementRow = {
  id: string;
  date: string;
  type: CashType;
  /** The expense head, or "". */
  head: string;
  /** An expense's quantity and rate, when it was given that way. */
  each: { quantity: number; ratePaise: number } | null;
  /** The worker, contractor or party the money went to, or "". */
  name: string;
  note: string;
  source: "office" | "site";
  credit: number;
  debit: number;
  cancellation: boolean;
  cancelled: boolean;
  recordedBy: string;
  /** The entry this is about: itself, or the one it cancels. Names and photos hang on it. */
  entryId: string;
};

/**
 * Credit is money sent to the site and debit is money spent. An office entry is both, because the
 * office paid it without going through the site's cash, so the balance does not move. A
 * cancellation is the same entry with a minus sign.
 */
export function statementRows(
  entries: readonly CashEntry[],
  advances: readonly AdvanceLine[],
  names: { entry: ReadonlyMap<string, string>; worker: ReadonlyMap<string, string> }
): StatementRow[] {
  const cancelled = new Set([...entries, ...advances].flatMap((e) => (e.reverses_id ? [e.reverses_id] : [])));
  const common = (e: CashEntry | AdvanceLine) => ({
    id: e.id,
    note: e.note ?? "",
    cancellation: e.reverses_id !== null,
    cancelled: cancelled.has(e.id),
    recordedBy: e.recorded_by,
    entryId: e.reverses_id ?? e.id
  });
  const signed = (e: CashEntry | AdvanceLine) => (e.reverses_id ? -e.amount_paise : e.amount_paise);
  const cash = entries.map((e): StatementRow => {
    const amount = signed(e);
    const office = e.source === "office";
    return {
      ...common(e),
      date: e.entry_date,
      type: e.category,
      head: e.head ?? "",
      each: e.quantity && e.rate_paise ? { quantity: e.quantity, ratePaise: e.rate_paise } : null,
      name: names.entry.get(e.reverses_id ?? e.id) ?? "",
      source: e.source,
      credit: office || e.category === "received" ? amount : 0,
      debit: office || e.category !== "received" ? amount : 0
    };
  });
  const paid = advances.map((a): StatementRow => ({
    ...common(a),
    date: a.paid_on,
    type: "advance",
    head: "",
    each: null,
    name: names.worker.get(a.worker_id) ?? "",
    source: "site",
    credit: 0,
    debit: signed(a)
  }));
  // Newest day first; the sort is stable, so each day keeps the order it was read in.
  return [...cash, ...paid].sort((a, b) => b.date.localeCompare(a.date));
}

export function statementTotals(rows: readonly StatementRow[]) {
  return rows.reduce((sum, r) => ({ credit: sum.credit + r.credit, debit: sum.debit + r.debit }), { credit: 0, debit: 0 });
}

/** One amount per type that has a row: money received, or money spent, in the order of CASH_TYPES. */
export function totalsByType(rows: readonly StatementRow[]): { type: CashType; amount: number }[] {
  return CASH_TYPES.flatMap((type) => {
    const of = rows.filter((r) => r.type === type);
    if (of.length === 0) return [];
    const totals = statementTotals(of);
    return [{ type, amount: type === "received" ? totals.credit : totals.debit }];
  });
}

export type BookRow = { in_paise: number; out_paise: number; advances_paise: number };

/** The cash with the site in-charge, from the rows of the cash book's totals views. */
export const bookBalance = (rows: readonly BookRow[]) =>
  rows.reduce((sum, r) => sum + r.in_paise - r.out_paise - r.advances_paise, 0);
