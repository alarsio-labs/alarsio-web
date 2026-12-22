import { inputClass } from "@/components/form";
import { Button } from "@/components/app/button";
import { Card } from "@/components/app/card";
import { Notice } from "@/components/app/notice";
import { StatusTag } from "@/components/app/status-tag";
import { formatDay } from "@/lib/dates";
import { t, type Lang } from "@/lib/i18n";
import { formatQty } from "@/lib/materials/stock";
import { percentDone, type WorkProgressRow } from "@/lib/work/rows";
import { addWorkItem, setWorkClosed, updateWorkItem } from "../work-actions";

type Props = {
  lang: Lang;
  org: string;
  siteId: string;
  archived: boolean;
  /** null when the items could not be read: never shown as "none". */
  items: WorkProgressRow[] | null;
};

function Fields({ lang, item }: { lang: Lang; item?: WorkProgressRow }) {
  const field = (label: string, input: React.ReactNode) => (
    <label className="au-field-row">
      <span className="ax-eyebrow">{label}</span>
      {input}
    </label>
  );
  return (
    <>
      {field(t(lang, "work.name"), <input name="name" required maxLength={120} defaultValue={item?.name} className={inputClass} />)}
      {!item && field(t(lang, "work.unit"), <input name="unit" required maxLength={20} placeholder="sqft" className={inputClass} />)}
      {field(t(lang, "work.target"), <input name="target" type="number" required min="0.001" step="0.001" defaultValue={item?.target_quantity} className={inputClass} />)}
      {field(t(lang, "work.start"), <input name="start" type="date" required defaultValue={item?.start_date} className={inputClass} />)}
      {field(t(lang, "work.end"), <input name="end" type="date" required defaultValue={item?.end_date} className={inputClass} />)}
    </>
  );
}

export function WorkItems({ lang, org, siteId, archived, items }: Props) {
  const hidden = (item?: WorkProgressRow) => (
    <>
      <input type="hidden" name="org_id" value={org} />
      <input type="hidden" name="site_id" value={siteId} />
      {item && <input type="hidden" name="item_id" value={item.id} />}
    </>
  );

  return (
    <Card title={t(lang, "work.title")} id="si-work">
      <p className="ax-empty">{t(lang, "work.note")}</p>
      {items === null ? (
        <Notice kind="error">{t(lang, "work.loadFailed")}</Notice>
      ) : items.length === 0 ? (
        <p className="mt-2">{t(lang, "work.none")}</p>
      ) : (
        <ul className="ov-todo mt-3">
          {items.map((item) => (
            <li key={item.id} className="flex-col items-stretch">
              <span>
                <span className="font-medium">{item.name}</span>
                {item.behind && <> <StatusTag tone="attention">{t(lang, "work.behind")}</StatusTag></>}
                {item.closed && <> <StatusTag tone="muted">{t(lang, "work.closed")}</StatusTag></>}
                <span className="mt-0.5 block text-neutral-600">
                  {t(lang, "work.done", { done: formatQty(item.done_quantity), target: formatQty(item.target_quantity), unit: item.unit, percent: percentDone(item.done_quantity, item.target_quantity) })}
                </span>
                <span className="block text-neutral-600">
                  {formatDay(item.start_date, lang)} – {formatDay(item.end_date, lang)}
                  {!item.closed && item.daily_quantity_needed !== null && item.daily_quantity_needed > 0 &&
                    ` · ${t(lang, "work.perDay", { quantity: formatQty(item.daily_quantity_needed), unit: item.unit })}`}
                </span>
              </span>
              {!archived && (
                <details>
                  <summary className="underline">{t(lang, "work.edit")}</summary>
                  <form action={updateWorkItem} className="mt-3 flex flex-wrap items-end gap-3">
                    {hidden(item)}
                    <Fields lang={lang} item={item} />
                    <Button type="submit">{t(lang, "work.save")}</Button>
                  </form>
                  <form action={setWorkClosed} className="mt-3">
                    {hidden(item)}
                    <input type="hidden" name="closed" value={String(!item.closed)} />
                    <Button type="submit" variant="secondary">{t(lang, item.closed ? "work.reopen" : "work.close")}</Button>
                  </form>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}

      {!archived && items !== null && (
        <form action={addWorkItem} className="mt-4 flex flex-wrap items-end gap-3">
          {hidden()}
          <Fields lang={lang} />
          <Button type="submit">{t(lang, "work.add")}</Button>
        </form>
      )}
    </Card>
  );
}
