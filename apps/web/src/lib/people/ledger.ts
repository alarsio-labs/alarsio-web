// The numbers on the person pages (#470). All money is whole paise.

export type WorkerMonth = {
  month: string;
  working_days: number;
  earned_paise: number | null;
  paid_paise: number | null;
  no_rate_days: number;
};

/** worker_ledger() rows, each with the balance after that month, and the totals. */
export function workerLedger(rows: readonly WorkerMonth[]) {
  const total = { days: 0, earned: 0, paid: 0, balance: 0, noRate: 0 };
  const months = [...rows]
    .sort((a, b) => a.month.localeCompare(b.month))
    .map((r) => {
      total.days += Number(r.working_days);
      total.earned += Number(r.earned_paise ?? 0);
      total.paid += Number(r.paid_paise ?? 0);
      total.noRate += Number(r.no_rate_days);
      total.balance = total.earned - total.paid;
      return { ...r, balance_paise: total.balance };
    });
  return { months, total };
}

export type PartyLine = {
  id: string;
  site_id: string;
  entry_date: string;
  created_at: string;
  kind: "bill" | "payment";
  amount_paise: number;
  note: string | null;
  reverses_id: string | null;
};

/** party_ledger_lines oldest first: a bill is a credit, a payment a debit, a cancellation takes its amount off. */
export function partyStatement(lines: readonly PartyLine[]) {
  const cancelled = new Set(lines.flatMap((l) => (l.reverses_id ? [l.reverses_id] : [])));
  let balance = 0;
  return [...lines]
    .sort((a, b) => a.entry_date.localeCompare(b.entry_date) || a.created_at.localeCompare(b.created_at))
    .map((l) => {
      const signed = l.reverses_id ? -Number(l.amount_paise) : Number(l.amount_paise);
      const credit = l.kind === "bill" ? signed : 0;
      const debit = l.kind === "payment" ? signed : 0;
      balance += credit - debit;
      return { ...l, credit, debit, balance, cancelled: cancelled.has(l.id), cancellation: l.reverses_id !== null };
    });
}

export type PartyTotals = { credit_paise: number; debit_paise: number; balance_paise: number };

/** party_balances has one row per site, already cut to the caller's sites. */
export function sumPartyBalances(rows: readonly PartyTotals[]): PartyTotals {
  return rows.reduce(
    (sum, r) => ({
      credit_paise: sum.credit_paise + Number(r.credit_paise),
      debit_paise: sum.debit_paise + Number(r.debit_paise),
      balance_paise: sum.balance_paise + Number(r.balance_paise)
    }),
    { credit_paise: 0, debit_paise: 0, balance_paise: 0 }
  );
}

/** The first and last day of ?month=YYYY-MM, or of today's month. */
export function monthRange(raw: unknown, today: string) {
  const month = typeof raw === "string" && /^20\d{2}-(0[1-9]|1[0-2])$/.test(raw) ? raw : today.slice(0, 7);
  const [y, m] = month.split("-").map(Number) as [number, number];
  return { month, from: `${month}-01`, to: `${month}-${new Date(Date.UTC(y, m, 0)).getUTCDate()}` };
}

/** The tab named in ?tab=, or the first one the role has. */
export function readTab<T extends string>(raw: unknown, tabs: readonly T[]): T {
  return tabs.find((t) => t === raw) ?? (tabs[0] as T);
}
