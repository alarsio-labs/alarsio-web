// Subcontractors (ADR-092, #478). Reads what the office typed, and what the views return.

export type Subcontractor = { id: string; name: string; phone: string | null; work_types: string | null };
export type OrderRow = {
  id: string;
  site_id: string;
  work_type: string;
  unit: string;
  quantity: number;
  done_quantity: number;
  over_quantity: boolean;
  rate_paise: number | null;
  total_paise: number | null;
};
export type WorkLine = {
  id: string;
  site_id: string;
  work_order_id: string;
  work_type: string;
  unit: string;
  entry_date: string;
  quantity: number;
  note: string | null;
  reverses_id: string | null;
  cancelled: boolean;
  amount_paise: number | null;
};
export type PaymentLine = { id: string; site_id: string; entry_date: string; amount_paise: number; note: string | null; cancelled: boolean };
export type Balance = { billed_paise: number; paid_paise: number; balance_paise: number };

export const SUB_SELECT = "id, name, phone, work_types";
export const ORDER_SELECT = "id, site_id, work_type, unit, quantity, done_quantity, over_quantity, rate_paise, total_paise";
export const WORK_SELECT = "id, site_id, work_order_id, work_type, unit, entry_date, quantity, note, reverses_id, cancelled, amount_paise";
export const PAYMENT_SELECT = "id, site_id, entry_date, amount_paise, note, cancelled";

export const TABS = ["details", "orders", "work", "payments"] as const;

/** Text within the column's length, trimmed; null for anything else. */
export function requiredText(v: unknown, max: number): string | null {
  const text = typeof v === "string" ? v.trim() : "";
  return text.length >= 1 && text.length <= max ? text : null;
}

/** As above, but blank is allowed and stored as null. `undefined` means too long. */
export function optionalText(v: unknown, max: number): string | null | undefined {
  const text = typeof v === "string" ? v.trim() : "";
  if (text.length > max) return undefined;
  return text || null;
}

export function workQuantity(v: unknown): number | null {
  if (typeof v !== "string" || !/^\d{1,7}(\.\d{1,3})?$/.test(v.trim())) return null;
  const n = Number(v.trim());
  return n > 0 && n <= 1_000_000 ? n : null;
}

/** Rupees as typed ("500", "500.5") to whole paise, up to one crore. */
export function rupeesToPaise(v: unknown): number | null {
  if (typeof v !== "string" || !/^\d{1,8}(\.\d{1,2})?$/.test(v.trim())) return null;
  const [rupees, fraction = ""] = v.trim().split(".");
  const paise = Number(rupees) * 100 + Number(fraction.padEnd(2, "0"));
  return paise > 0 && paise <= 1_000_000_000 ? paise : null;
}

/** The views return three decimals ("110.000"); show 110. */
export const shownQuantity = (n: number): string => String(Number(n));

/** subcontractor_balances has one row per subcontractor and site. */
export function sumBalances(rows: readonly Balance[]): Balance {
  return rows.reduce(
    (sum, r) => ({
      billed_paise: sum.billed_paise + Number(r.billed_paise),
      paid_paise: sum.paid_paise + Number(r.paid_paise),
      balance_paise: sum.balance_paise + Number(r.balance_paise)
    }),
    { billed_paise: 0, paid_paise: 0, balance_paise: 0 }
  );
}

export function subcontractorErrorCode(sqlstate: string | undefined) {
  if (sqlstate === "42501") return "subcontractor_forbidden" as const;
  if (sqlstate === "PS411") return "subcontractor_off" as const;
  if (sqlstate === "PS410") return "subcontractor_backdated" as const;
  if (sqlstate === "55000") return "subcontractor_archived" as const;
  if (sqlstate === "23505") return "subcontractor_done" as const;
  if (sqlstate === "22023" || sqlstate === "23514") return "subcontractor_input" as const;
  return "generic" as const;
}
