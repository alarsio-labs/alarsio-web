import { Button } from "@/components/app/button";
import { Card } from "@/components/app/card";
import { Field, inputClass } from "@/components/form";
import { DEFAULT_HEADS, headText } from "@/lib/cash/expense";
import { todayInIndia } from "@/lib/dates";
import { t as tr, type Key, type Lang } from "@/lib/i18n";
import { addExpense } from "./actions";

export function ExpenseForm({ lang, org, siteId, heads, office }: { lang: Lang; org: string; siteId: string; heads: string[]; office: boolean }) {
  const t = (key: Key) => tr(lang, key);
  const today = todayInIndia();
  return (
    <Card title={t("expense.add")} id="cash-expense">
      <details>
        <summary className="ax-btn ax-btn-secondary ax-btn-sm list-none">{t("expense.add")}</summary>
        <form action={addExpense} className="mt-3 grid gap-3 sm:grid-cols-2">
          <input type="hidden" name="org_id" value={org} />
          <input type="hidden" name="site_id" value={siteId} />
          <input type="hidden" name="expense_id" value={crypto.randomUUID()} />
          <Field label={t("expense.head")}>
            <select name="head" required className={inputClass}>
              {[...DEFAULT_HEADS, ...heads].map((h) => (
                <option key={h} value={h}>{headText(lang, h)}</option>
              ))}
            </select>
          </Field>
          {office && (
            <Field label={t("cash.paidBy")}>
              <select name="source" className={inputClass}>
                <option value="office">{t("list.office")}</option>
                <option value="site">{t("list.site")}</option>
              </select>
            </Field>
          )}
          <Field label={t("expense.quantity")}>
            <input name="quantity" inputMode="decimal" className={inputClass} />
          </Field>
          <Field label={t("expense.rate")}>
            <input name="rate" inputMode="decimal" className={inputClass} />
          </Field>
          <Field label={t("expense.amount")}>
            <input name="amount" inputMode="decimal" className={inputClass} />
          </Field>
          <Field label={t("common.date")}>
            <input name="paid_on" type="date" required defaultValue={today} max={today} className={inputClass} />
          </Field>
          <Field label={t("list.note")}>
            <input name="note" maxLength={500} className={inputClass} />
          </Field>
          <div className="self-end">
            <Button type="submit">{t("expense.save")}</Button>
          </div>
        </form>
      </details>
    </Card>
  );
}
