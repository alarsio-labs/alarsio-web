import { describe, expect, it } from "vitest";
import { t, type Key, type Vars } from "@/lib/i18n";
import { describeEdit, isEditRow, type EditRow, type Lookups, type Report, type Revision } from "./rows";

const ID = "aaaaaaaa-0000-4000-8000-000000000001";
const say = (key: Key, vars?: Vars) => t("en", key, vars);

const row = (table_name: EditRow["table_name"], new_data: Record<string, unknown>, old_data: Record<string, unknown> | null = null): EditRow => ({
  audit_id: 7,
  table_name,
  row_id: "rev-1",
  actor_id: ID,
  occurred_at: "2026-12-22T09:00:00+00:00",
  site_id: ID,
  old_data,
  new_data,
  checked_by: null,
  checked_at: null
});

const revision = (over: Partial<Revision> = {}): Revision => ({
  id: "rev-1",
  report_id: "rep-1",
  revision_no: 1,
  headcount: 6,
  serious_blocker: false,
  safety_incident: false,
  work_quantities: { brick: 10 },
  ...over
});
const report: Report = { id: "rep-1", report_date: "2026-12-21", headcount: 9, serious_blocker: true, safety_incident: false, work_quantities: { brick: 12 } };

const look = (revisions: Revision[] = []): Lookups => ({
  workers: new Map([["w1", "Asha Rao"]]),
  materials: new Map([["m1", { name: "Cement", unit: "bag" }]]),
  workItems: new Map([["brick", { name: "Brickwork", unit: "sqft" }]]),
  revisions,
  reports: new Map([[report.id, report]])
});

describe("describeEdit", () => {
  it("shows only what changed on an attendance mark", () => {
    const edit = describeEdit(
      row("attendance_entries", { worker_id: "w1", attendance_date: "2026-12-21", status: "half_day", overtime_hours: 0 }, { status: "present", overtime_hours: 0 }),
      look(),
      say
    );
    expect(edit).toMatchObject({ subject: "Asha Rao", recordDate: "2026-12-21", note: null });
    expect(edit.changes).toEqual([{ what: "Mark", before: "Present", after: "Half day" }]);
  });

  it("says so when only the note changed, which the trail does not keep", () => {
    const same = { worker_id: "w1", status: "present", overtime_hours: 0 };
    const edit = describeEdit(row("attendance_entries", same, same), look(), say);
    expect(edit.changes).toEqual([]);
    expect(edit.note).toBe("ed.onlyNote");
  });

  it("shows a cash and an advance reversal as the amount reversed", () => {
    expect(describeEdit(row("cash_entries", { category: "food", amount_paise: 50000 }), look(), say).changes).toEqual([
      { what: "Food", before: "₹500", after: "Reversed" }
    ]);
    const advance = describeEdit(row("worker_advances", { worker_id: "w1", amount_paise: 20050 }), look(), say);
    expect(advance.subject).toBe("Asha Rao");
    expect(advance.changes).toEqual([{ what: "Amount", before: "₹200.50", after: "Reversed" }]);
  });

  it("shows a stock correction with its sign and unit", () => {
    expect(describeEdit(row("material_transactions", { material_id: "m1", quantity: 5 }), look(), say).changes[0]?.after).toBe("+5 bag");
    expect(describeEdit(row("material_transactions", { material_id: "m1", quantity: -1.5 }), look(), say).changes[0]?.after).toBe("-1.5 bag");
  });

  it("compares the latest revision of a report with the report now", () => {
    const edit = describeEdit(row("daily_report_revisions", {}), look([revision()]), say);
    expect(edit).toMatchObject({ reportId: "rep-1", recordDate: "2026-12-21", note: null });
    expect(edit.changes).toEqual([
      { what: "Headcount", before: "6", after: "9" },
      { what: "Serious blocker", before: "No", after: "Yes" },
      { what: "Brickwork", before: "10 sqft", after: "12 sqft" }
    ]);
  });

  it("compares an earlier revision with the next one, not with the report now", () => {
    const next = revision({ id: "rev-2", revision_no: 2, headcount: 8 });
    const edit = describeEdit(row("daily_report_revisions", {}), look([revision(), next]), say);
    expect(edit.changes).toEqual([{ what: "Headcount", before: "6", after: "8" }]);
  });

  it("says so when no kept value changed, and skips quantities a revision never held", () => {
    const old = revision({ headcount: 9, serious_blocker: true, work_quantities: null });
    const edit = describeEdit(row("daily_report_revisions", {}), look([old]), say);
    expect(edit.changes).toEqual([]);
    expect(edit.note).toBe("ed.onlyText");
  });
});

describe("isEditRow", () => {
  it("takes a queue row and refuses a table that is not an edit source", () => {
    const good = { ...row("cash_entries", {}), row_id: ID };
    expect(isEditRow(good)).toBe(true);
    expect(isEditRow({ ...good, table_name: "workers" })).toBe(false);
    expect(isEditRow({ ...good, new_data: null })).toBe(false);
  });
});
