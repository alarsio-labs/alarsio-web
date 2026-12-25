import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { monthDays, registerLines, registerXlsx, type EntryRow, type RosterRow } from "./register";

const roster = (over: Partial<RosterRow> = {}): RosterRow => ({
  worker_id: "w1",
  worker_code: "W-001",
  name: "Asha",
  trade: "Mason",
  assigned_at: "2026-11-02T04:00:00Z",
  unassigned_at: null,
  ...over
});

const entry = (day: number, over: Partial<EntryRow> = {}): EntryRow => ({
  worker_id: "w1",
  work_date: `2026-12-${String(day).padStart(2, "0")}`,
  status: "present",
  overtime_hours: 0,
  day_status: "approved",
  ...over
});

const ENTRIES: EntryRow[] = [
  entry(1, { overtime_hours: 2 }),
  entry(2, { status: "absent" }),
  entry(3, { status: "half_day", overtime_hours: 1.5 }),
  entry(4, { status: "leave" }),
  // Joined on 10 December: assigned at 00:30 India time, still 9 December in UTC.
  entry(10, { worker_id: "w2", overtime_hours: 0.1 }),
  entry(11, { worker_id: "w2", overtime_hours: 0.2, day_status: "open" })
];
const ROSTER = [roster(), roster({ worker_id: "w2", worker_code: "W-002", name: "Bala", trade: null, assigned_at: "2026-12-09T19:00:00Z" })];

/** The cells of one worker's row, by day number, and their counts. */
function workerRow(lines: string[][], name: string) {
  const line = lines.find((l) => l[1] === name) ?? [];
  return { day: (n: number) => line[2 + n], counts: line.slice(-5) };
}

describe("month register", () => {
  const { lines } = registerLines("Tower A", "2026-12", ROSTER, ENTRIES);

  it("has a column for every day of the month", () => {
    expect(monthDays("2026-12")).toHaveLength(31);
    expect(monthDays("2028-02")).toHaveLength(29);
    expect(lines[1]).toHaveLength(3 + 31 + 5);
    expect(lines[1]?.slice(3, 6)).toEqual(["1", "2", "3"]);
  });

  it("shows present, absent, half day, leave and overtime, with totals", () => {
    const asha = workerRow(lines, "Asha");
    expect([1, 2, 3, 4, 5].map(asha.day)).toEqual(["P+2", "A", "H+1.5", "L", ""]);
    expect(asha.counts).toEqual(["1", "1", "1", "1", "3.5"]);
  });

  it("marks the days before a worker joined, on India days", () => {
    const bala = workerRow(lines, "Bala");
    expect([1, 9, 10, 11, 12].map(bala.day)).toEqual(["-", "-", "P+0.1", "P+0.2", ""]);
    expect(bala.counts).toEqual(["2", "0", "0", "0", "0.3"]);
  });

  it("adds up the workers in the totals row", () => {
    expect(lines.find((l) => l[1] === "Total")?.slice(-5)).toEqual(["3", "1", "1", "1", "3.8"]);
  });

  it("names the days that are not approved yet", () => {
    expect(lines.at(-1)).toEqual(["Not yet approved: 2026-12-11"]);
    const approved = registerLines("Tower A", "2026-12", ROSTER, [entry(1)]).lines;
    expect(approved.at(-1)?.[0]).toMatch(/^P present/);
  });

  it("leaves out a worker who left before the month and lists an unmarked one once", () => {
    const names = registerLines(
      "Tower A",
      "2026-12",
      [
        roster({ worker_id: "gone", name: "Gone", unassigned_at: "2026-11-20T04:00:00Z" }),
        roster({ worker_id: "back", name: "Back", unassigned_at: "2026-12-05T04:00:00Z" }),
        roster({ worker_id: "back", name: "Back", assigned_at: "2026-12-20T04:00:00Z" })
      ],
      []
    ).lines.filter((l) => l[0] === "W-001");
    expect(names.map((l) => l[1])).toEqual(["Back"]);
    expect([5, 6, 19, 20].map((n) => names[0]?.[2 + n])).toEqual(["", "-", "-", ""]);
  });

  it("refuses to make a file with a marked worker missing", () => {
    expect(() => registerLines("Tower A", "2026-12", [], [entry(1)])).toThrow();
  });

  it("is an Excel file an independent reader opens, past column Z", async () => {
    const file = registerXlsx("Tower A", "2026-12", ROSTER, ENTRIES);
    const { readSheet } = await import("read-excel-file/node");
    const { Buffer } = await import("node:buffer");
    const cells = (await readSheet(Buffer.from(file))) as unknown[][];
    const asha = cells.find((r) => r[1] === "Asha") ?? [];
    expect(asha.slice(3, 7)).toEqual(["P+2", "A", "H+1.5", "L"]);
    expect(asha.slice(-5)).toEqual([1, 1, 1, 1, 3.5]);
    // Day numbers stay text; the 31st is in column AH.
    expect(cells[1]?.[33]).toBe("31");
    expect(strFromU8(unzipSync(file)["xl/worksheets/sheet1.xml"] as Uint8Array)).toContain('r="AM2"');
  });
});
