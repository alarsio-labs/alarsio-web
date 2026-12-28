import { Button } from "./button";
import { Card } from "./card";
import { DataTable } from "./data-table";
import { inputClass } from "@/components/form";
import { dayLabel } from "@/lib/app/dates";
import { t, type Lang } from "@/lib/i18n";
import { formatQuantity } from "@/lib/wages/summary";

export type DayEntry = { entry_id: string; site_id: string; worker_id: string; work_date: string; status: string; overtime_hours: number };

/** One month of approved days, for a worker or for a contractor's gang (#470). */
export function MonthAttendance({
  lang,
  hidden,
  month,
  entries,
  siteName,
  workerName
}: {
  lang: Lang;
  hidden: Record<string, string>;
  month: string;
  entries: readonly DayEntry[];
  siteName: Map<string, string>;
  /** Given for a gang, which has many workers. */
  workerName?: Map<string, string>;
}) {
  return (
    <Card title={t(lang, "pp.tab.attendance")} id="pp-attendance">
      <form method="get" className="mb-4 flex flex-wrap items-end gap-3 ax-noprint">
        {Object.entries(hidden).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <label className="au-field-row">
          <span className="ax-eyebrow">{t(lang, "pp.month")}</span>
          <input name="month" type="month" defaultValue={month} className={inputClass} />
        </label>
        <Button type="submit" variant="secondary">{t(lang, "common.show")}</Button>
      </form>
      <DataTable<DayEntry>
        caption={t(lang, "pp.tab.attendance")}
        rows={entries}
        rowKey={(e) => e.entry_id}
        minWidth={480}
        empty={t(lang, "pp.noDays")}
        columns={[
          { key: "date", label: t(lang, "common.date"), render: (e) => dayLabel(e.work_date, lang) },
          ...(workerName ? [{ key: "worker", label: t(lang, "common.worker"), render: (e: DayEntry) => workerName.get(e.worker_id) ?? "—" }] : []),
          { key: "site", label: t(lang, "common.site"), render: (e) => siteName.get(e.site_id) ?? "—" },
          { key: "status", label: t(lang, "common.status"), render: (e) => t(lang, `att.entry.${e.status}` as Parameters<typeof t>[1]) },
          { key: "ot", label: t(lang, "wg.c.otHours"), numeric: true, render: (e) => formatQuantity(Number(e.overtime_hours)) }
        ]}
      />
    </Card>
  );
}
