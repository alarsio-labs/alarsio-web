import { formatRupees } from "@/lib/advances/rows";
import type { Key, Vars } from "@/lib/i18n";
import { formatQty } from "@/lib/materials/stock";
import { quantitiesOf } from "@/lib/work/rows";
import { UUID } from "@/lib/uuid";

// The owner's edit review queue (#438). edit_review_queue carries the values the audit
// trail keeps (ADR-071); a daily report's values before an edit are in its revisions.

export const EDIT_TABLES = ["attendance_entries", "cash_entries", "worker_advances", "material_transactions", "daily_report_revisions"] as const;
type EditTable = (typeof EDIT_TABLES)[number];
type Facts = Record<string, unknown>;

export type EditRow = {
  audit_id: number;
  table_name: EditTable;
  row_id: string;
  actor_id: string;
  occurred_at: string;
  site_id: string;
  old_data: Facts | null;
  new_data: Facts;
  checked_by: string | null;
  checked_at: string | null;
};

type ReportValues = { headcount: number | null; serious_blocker: boolean; safety_incident: boolean; work_quantities?: unknown };
export type Revision = ReportValues & { id: string; report_id: string; revision_no: number };
export type Report = ReportValues & { id: string; report_date: string };
type Named = { name: string; unit: string };

export type Lookups = {
  workers: ReadonlyMap<string, string>;
  materials: ReadonlyMap<string, Named>;
  workItems: ReadonlyMap<string, Named>;
  revisions: readonly Revision[];
  reports: ReadonlyMap<string, Report>;
};

export type Change = { what: string; before: string; after: string };
export type Edit = {
  kind: Key;
  subject: string;
  recordDate: string | null;
  changes: Change[];
  /** Why there is no old and new value to show. */
  note: Key | null;
  reportId: string | null;
};

type Say = (key: Key, vars?: Vars) => string;

const isFacts = (v: unknown): v is Facts => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown): string => (typeof v === "string" ? v : "");

export function isEditRow(v: unknown): v is EditRow {
  return (
    isFacts(v) &&
    typeof v.audit_id === "number" &&
    EDIT_TABLES.some((t) => t === v.table_name) &&
    UUID.test(text(v.row_id)) &&
    UUID.test(text(v.actor_id)) &&
    typeof v.occurred_at === "string" &&
    UUID.test(text(v.site_id)) &&
    (v.old_data === null || isFacts(v.old_data)) &&
    isFacts(v.new_data) &&
    (v.checked_at === null || typeof v.checked_at === "string")
  );
}

const reportValues = (v: Facts) =>
  (v.headcount === null || typeof v.headcount === "number") && typeof v.serious_blocker === "boolean" && typeof v.safety_incident === "boolean";

export const isRevision = (v: unknown): v is Revision =>
  isFacts(v) && typeof v.id === "string" && typeof v.report_id === "string" && typeof v.revision_no === "number" && reportValues(v);

export const isReport = (v: unknown): v is Report => isFacts(v) && typeof v.id === "string" && typeof v.report_date === "string" && reportValues(v);

function reportChanges(before: Revision, after: ReportValues, items: ReadonlyMap<string, Named>, say: Say): Change[] {
  const yesNo = (v: boolean) => say(v ? "ed.yes" : "ed.no");
  const changes: Change[] = [];
  const add = (what: string, a: string, b: string) => {
    if (a !== b) changes.push({ what, before: a, after: b });
  };
  add(say("rp.col.headcount"), String(before.headcount ?? "—"), String(after.headcount ?? "—"));
  add(say("ed.f.blocker"), yesNo(before.serious_blocker), yesNo(after.serious_blocker));
  add(say("ed.f.safety"), yesNo(before.safety_incident), yesNo(after.safety_incident));
  // A revision from before work quantities existed holds none: nothing to compare with.
  if (before.work_quantities != null) {
    const a = quantitiesOf(before.work_quantities);
    const b = quantitiesOf(after.work_quantities);
    for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const item = items.get(id);
      const qty = (n: number) => `${formatQty(n)} ${item?.unit ?? ""}`.trim();
      add(item?.name ?? say("ed.f.work"), qty(a[id] ?? 0), qty(b[id] ?? 0));
    }
  }
  return changes;
}

/** One queue row in words: what was edited, and the old and new values that are kept. */
export function describeEdit(row: EditRow, look: Lookups, say: Say): Edit {
  const now = row.new_data;
  const was = row.old_data ?? {};
  const worker = look.workers.get(text(now.worker_id)) ?? say("common.worker");
  const edit = { note: null, reportId: null };

  switch (row.table_name) {
    case "attendance_entries": {
      const mark = (v: unknown) => say(`att.entry.${text(v)}` as Key);
      const changes: Change[] = [];
      if (was.status !== now.status) changes.push({ what: say("ed.f.mark"), before: mark(was.status), after: mark(now.status) });
      if (was.overtime_hours !== now.overtime_hours) {
        changes.push({ what: say("ed.f.overtime"), before: String(was.overtime_hours), after: String(now.overtime_hours) });
      }
      return {
        ...edit,
        kind: "ed.kind.attendance",
        subject: worker,
        recordDate: text(now.attendance_date),
        changes,
        note: changes.length === 0 ? "ed.onlyNote" : null
      };
    }
    // A reversal repeats the amount it cancels.
    case "cash_entries": {
      const category = say(`ed.cat_${text(now.category)}` as Key);
      return {
        ...edit,
        kind: "ed.kind.cash",
        subject: category,
        recordDate: text(now.entry_date),
        changes: [{ what: category, before: formatRupees(Number(now.amount_paise)), after: say("ed.reversed") }]
      };
    }
    case "worker_advances":
      return {
        ...edit,
        kind: "ed.kind.advance",
        subject: worker,
        recordDate: text(now.paid_on),
        changes: [{ what: say("ed.f.amount"), before: formatRupees(Number(now.amount_paise)), after: say("ed.reversed") }]
      };
    case "material_transactions": {
      const material = look.materials.get(text(now.material_id));
      const n = Number(now.quantity);
      return {
        ...edit,
        kind: "ed.kind.material",
        subject: material?.name ?? say("ed.f.stock"),
        recordDate: text(now.occurred_on),
        changes: [{ what: say("ed.f.stock"), before: "—", after: `${n > 0 ? "+" : ""}${formatQty(n)} ${material?.unit ?? ""}`.trim() }]
      };
    }
    case "daily_report_revisions": {
      const before = look.revisions.find((r) => r.id === row.row_id);
      const report = before && look.reports.get(before.report_id);
      // The values after this edit are what the next edit replaced, or else the report now.
      const after = before && (look.revisions.find((r) => r.report_id === before.report_id && r.revision_no === before.revision_no + 1) ?? report);
      const changes = before && after ? reportChanges(before, after, look.workItems, say) : [];
      return {
        kind: "ed.kind.report",
        subject: "",
        recordDate: report?.report_date ?? null,
        changes,
        note: changes.length === 0 ? "ed.onlyText" : null,
        reportId: before?.report_id ?? null
      };
    }
  }
}
