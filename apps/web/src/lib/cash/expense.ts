// Other expenses (ADR-092): a cash entry with a head. The database holds every rule here too
// (apply_cash_entry); these checks only say what is wrong before it does.
import { cleanAdvanceInput } from "../advances/input";
import { t, type Lang } from "../i18n";
import type { MessageCode } from "../messages";
import { cashTypeKey } from "./view";
import { isCashType } from "./statement";

export const DEFAULT_HEADS = ["ration", "water", "tea", "electricity", "repairs"] as const;
type DefaultHead = (typeof DEFAULT_HEADS)[number];
const isDefaultHead = (v: string): v is DefaultHead => DEFAULT_HEADS.some((h) => h === v);

/** What to call a cash type or an expense head. A head the owner added is shown as typed. */
export function headText(lang: Lang, head: string): string {
  if (isDefaultHead(head)) return t(lang, `expense.head.${head}`);
  return isCashType(head) ? t(lang, cashTypeKey(head)) : head;
}

const QUANTITY = /^\d{1,6}(\.\d{1,3})?$/;
const RATE = /^\d{1,7}(\.\d{1,2})?$/;

export type ExpenseInput = {
  head: string;
  source: "site" | "office";
  paidOn: string;
  amountPaise: number;
  note: string | null;
  quantity: number | null;
  ratePaise: number | null;
};

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Either an amount, or a quantity and a rate that give it. */
export function cleanExpenseInput(
  raw: { head: unknown; source: unknown; amount: unknown; quantity: unknown; rate: unknown; paidOn: unknown; note: unknown },
  now: Date = new Date()
): { ok: true; value: ExpenseInput } | { ok: false; code: MessageCode } {
  const head = text(raw.head);
  const source = raw.source === "office" ? "office" : "site";
  if (head === "") return { ok: false, code: "expense_rule" };
  const quantityText = text(raw.quantity);
  const rateText = text(raw.rate);
  let quantity: number | null = null;
  let ratePaise: number | null = null;
  let amount: unknown = raw.amount;
  if (quantityText !== "" || rateText !== "") {
    if (!QUANTITY.test(quantityText) || !RATE.test(rateText)) return { ok: false, code: "expense_quantity" };
    const milli = Math.round(Number(quantityText) * 1000);
    ratePaise = Math.round(Number(rateText) * 100);
    if (milli <= 0 || ratePaise <= 0) return { ok: false, code: "expense_quantity" };
    quantity = milli / 1000;
    amount = (Math.round((milli * ratePaise) / 1000) / 100).toFixed(2);
  }
  const rest = cleanAdvanceInput({ amount, paidOn: raw.paidOn, note: raw.note }, now);
  if (!rest.ok) return rest;
  return { ok: true, value: { head, source, quantity, ratePaise, ...rest.value } };
}
