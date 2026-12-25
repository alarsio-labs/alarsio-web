import { todayInIndia } from "@/lib/dates";
import { xlsxFile } from "@/lib/xlsx";

// The month attendance register of one site (#410): one row per worker, one column
// per day. Built from two published views, worker_roster and attendance_month_entries.
// It carries days and hours only, never a rate or an amount.

export type RosterRow = {
  worker_id: string;
  worker_code: string | null;
  name: string;
  trade: string | null;
  assigned_at: string;
  unassigned_at: string | null;
};

export type Mark = "present" | "half_day" | "leave" | "absent";

export type EntryRow = {
  worker_id: string;
  work_date: string;
  status: Mark;
  overtime_hours: number;
  day_status: string;
};

const LETTER: Record<Mark, string> = { present: "P", half_day: "H", leave: "L", absent: "A" };
// The order of the count columns.
const MARKS: readonly Mark[] = ["present", "half_day", "leave", "absent"];

const object = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const textOrNull = (v: unknown) => v === null || typeof v === "string";

export function isRosterRow(v: unknown): v is RosterRow {
  return (
    object(v) &&
    typeof v.worker_id === "string" &&
    textOrNull(v.worker_code) &&
    typeof v.name === "string" &&
    textOrNull(v.trade) &&
    typeof v.assigned_at === "string" &&
    textOrNull(v.unassigned_at)
  );
}

export function isEntryRow(v: unknown): v is EntryRow {
  return (
    object(v) &&
    typeof v.worker_id === "string" &&
    typeof v.work_date === "string" &&
    MARKS.includes(v.status as Mark) &&
    typeof v.overtime_hours === "number" &&
    typeof v.day_status === "string"
  );
}

export const MONTH = /^20\d{2}-(0[1-9]|1[0-2])$/;

/** Every date of a YYYY-MM month, as YYYY-MM-DD. */
export function monthDays(month: string): string[] {
  const [year, m] = month.split("-").map(Number) as [number, number];
  const count = new Date(Date.UTC(year, m, 0)).getUTCDate();
  return Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
}

const hours = (hundredths: number) => String(hundredths / 100);

/**
 * The sheet's rows. A worker is listed when they were on the site at any time in the
 * month or have a mark in it. Throws if a mark has no roster row: a file with a
 * worker missing from it must not be made.
 */
export function registerLines(
  siteName: string,
  month: string,
  roster: readonly RosterRow[],
  entries: readonly EntryRow[]
): { lines: string[][]; days: number; workers: number } {
  const days = monthDays(month);
  const first = days[0] as string;
  const last = days[days.length - 1] as string;

  const marks = new Map<string, Map<string, EntryRow>>();
  for (const e of entries) {
    const byDay = marks.get(e.worker_id) ?? new Map<string, EntryRow>();
    marks.set(e.worker_id, byDay.set(e.work_date, e));
  }

  // A worker moved off and back on has several roster rows. Days are India days.
  const workers = new Map<string, { row: RosterRow; spans: { from: string; to: string | null }[] }>();
  for (const r of roster) {
    const worker = workers.get(r.worker_id) ?? { row: r, spans: [] };
    worker.spans.push({
      from: todayInIndia(new Date(r.assigned_at)),
      to: r.unassigned_at === null ? null : todayInIndia(new Date(r.unassigned_at))
    });
    workers.set(r.worker_id, worker);
  }
  for (const id of marks.keys()) {
    if (!workers.has(id)) throw new Error("a marked worker is missing from the roster");
  }

  const listed = [...workers.entries()]
    .filter(([id, w]) => marks.has(id) || w.spans.some((s) => s.from <= last && (s.to === null || s.to >= first)))
    .sort(([, a], [, b]) => a.row.name.localeCompare(b.row.name) || (a.row.worker_code ?? "").localeCompare(b.row.worker_code ?? ""));

  const totals = [0, 0, 0, 0, 0];
  const body = listed.map(([id, w]) => {
    const counts = [0, 0, 0, 0, 0];
    const cells = days.map((day) => {
      const mark = marks.get(id)?.get(day);
      if (!mark) return w.spans.some((s) => s.from <= day && (s.to === null || s.to >= day)) ? "" : "-";
      const overtime = Math.round(mark.overtime_hours * 100);
      counts[MARKS.indexOf(mark.status)]! += 1;
      counts[4]! += overtime;
      return overtime > 0 ? `${LETTER[mark.status]}+${hours(overtime)}` : LETTER[mark.status];
    });
    counts.forEach((n, i) => (totals[i]! += n));
    return [w.row.worker_code ?? "", w.row.name, w.row.trade ?? "", ...cells, ...counts.slice(0, 4).map(String), hours(counts[4]!)];
  });

  const unapproved = [...new Set(entries.filter((e) => e.day_status !== "approved").map((e) => e.work_date))].sort();

  const lines = [
    [`Attendance register: ${siteName}, ${month}`],
    ["Code", "Name", "Trade", ...days.map((d) => String(Number(d.slice(8)))), "Present", "Half day", "Leave", "Absent", "OT hours"],
    ...body,
    ["", "Total", "", ...days.map(() => ""), ...totals.slice(0, 4).map(String), hours(totals[4]!)],
    [],
    ["P present, H half day, L leave, A absent, +n overtime hours, - not on this site, blank not marked"],
    ...(unapproved.length > 0 ? [[`Not yet approved: ${unapproved.join(", ")}`]] : [])
  ];
  return { lines, days: days.length, workers: body.length };
}

export function registerXlsx(
  siteName: string,
  month: string,
  roster: readonly RosterRow[],
  entries: readonly EntryRow[]
): Uint8Array {
  const { lines, days, workers } = registerLines(siteName, month, roster, entries);
  return xlsxFile(month, lines, {
    // Only the counts, to the right of the days, in the worker rows and the totals row.
    numeric: (r, c) => r >= 2 && r <= workers + 2 && c >= days + 3,
    widths: [10, 24, 14, ...Array.from({ length: days }, () => 5), 9, 9, 7, 8, 9]
  });
}
