import { t, type Key, type Lang } from "@/lib/i18n";
import type { CashType, StatementRow } from "./statement";

// Words and sorting shared by the cash page and its Excel file.

export const CASH_SORTS = ["date", "type", "name"] as const;

export const cashTypeKey = (type: CashType): Key => (type === "advance" ? "cash.advance" : `ed.cat_${type}`);

export const cashSortValues = (lang: Lang) => ({
  date: (r: StatementRow) => r.date,
  type: (r: StatementRow) => t(lang, cashTypeKey(r.type)),
  name: (r: StatementRow) => r.name
});
