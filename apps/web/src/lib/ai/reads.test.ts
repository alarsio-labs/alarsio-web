import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { attendanceDays, materialBalances, reportStatus, wageDays } from "./reads";

const ORG = "11111111-1111-4111-8111-111111111111";
const OTHER_ORG = "99999999-9999-4999-8999-999999999999";
const SITE_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SITE_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const FOREIGN_SITE = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const PERIOD = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const FOREIGN_PERIOD = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

type Row = Record<string, unknown>;

// A stand-in for the Supabase client that, like RLS plus the org filter, returns only the
// rows that match every filter it was given. A read that forgets the org filter would see
// the other organisation's rows here, and the tests below would fail.
function fake(tables: Record<string, Row[]>, failing?: string) {
  const calls: { table: string; eq: Record<string, unknown> }[] = [];
  const from = (table: string) => {
    const eq: Record<string, unknown> = {};
    const checks: ((r: Row) => boolean)[] = [];
    const sorts: [string, boolean][] = [];
    let max = Infinity;
    let start = 0;
    const b = {
      select: () => b,
      eq: (c: string, v: unknown) => ((eq[c] = v), checks.push((r) => r[c] === v), b),
      gte: (c: string, v: string) => (checks.push((r) => String(r[c]) >= v), b),
      lte: (c: string, v: string) => (checks.push((r) => String(r[c]) <= v), b),
      order: (c: string, o?: { ascending: boolean }) => (sorts.push([c, o?.ascending !== false]), b),
      limit: (n: number) => ((max = n), b),
      range: (a: number, z: number) => ((start = a), (max = z - a + 1), b),
      then: (ok: (v: { data: Row[] | null; error: unknown }) => unknown, no?: (e: unknown) => unknown) => {
        calls.push({ table, eq });
        if (table === failing) return Promise.resolve({ data: null, error: { message: "boom" } }).then(ok, no);
        const data = (tables[table] ?? [])
          .filter((r) => checks.every((c) => c(r)))
          .sort((x, y) => {
            for (const [c, asc] of sorts) {
              const d = String(x[c]).localeCompare(String(y[c]));
              if (d !== 0) return asc ? d : -d;
            }
            return 0;
          })
          .slice(start, start + max);
        return Promise.resolve({ data, error: null }).then(ok, no);
      }
    };
    return b;
  };
  return { sb: { from } as unknown as SupabaseClient, calls };
}

const sites = [
  { org_id: ORG, id: SITE_A, name: "Andheri", status: "active" },
  { org_id: ORG, id: SITE_B, name: "Borivali", status: "active" },
  { org_id: ORG, id: "ffffffff-ffff-4fff-8fff-ffffffffffff", name: "Old yard", status: "archived" },
  { org_id: OTHER_ORG, id: FOREIGN_SITE, name: "Rival site", status: "active" }
];
const report = (org: string, site: string, status = "submitted") => ({
  org_id: org, site_id: site, report_date: "2026-11-30", status, headcount: 12, serious_blocker: false, safety_incident: true
});

describe("reportStatus", () => {
  it("names the sites, and lists the active sites that filed nothing", async () => {
    const { sb } = fake({ site_directory: sites, daily_report_status: [report(ORG, SITE_A)] });
    expect(await reportStatus(sb, ORG, { date: "2026-11-30" })).toEqual({
      date: "2026-11-30",
      reports: [{ site: "Andheri", status: "submitted", headcount: 12, serious_blocker: false, safety_incident: true }],
      not_filed: ["Borivali"],
      truncated: false
    });
  });

  it("filters every table by the organisation and never returns the other organisation's rows", async () => {
    const { sb, calls } = fake({ site_directory: sites, daily_report_status: [report(ORG, SITE_A), report(OTHER_ORG, FOREIGN_SITE)] });
    const r = await reportStatus(sb, ORG, { date: "2026-11-30" });
    expect(JSON.stringify(r)).not.toContain("Rival");
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((c) => c.eq.org_id === ORG)).toBe(true);
  });

  it("returns nothing for a site of another organisation", async () => {
    const { sb } = fake({ site_directory: sites, daily_report_status: [report(OTHER_ORG, FOREIGN_SITE)] });
    expect(await reportStatus(sb, ORG, { date: "2026-11-30", site_id: FOREIGN_SITE })).toMatchObject({ reports: [], not_filed: null });
  });

  it("refuses a bad date or site id without reading anything", async () => {
    const { sb, calls } = fake({});
    expect(await reportStatus(sb, ORG, { date: "30/11/2026" })).toHaveProperty("error");
    expect(await reportStatus(sb, ORG, { date: "2026-02-31" })).toHaveProperty("error");
    expect(await reportStatus(sb, ORG, { site_id: "x'; drop table sites;--" })).toHaveProperty("error");
    expect(calls).toHaveLength(0);
  });

  it("says when the list was cut, and does not guess who filed nothing", async () => {
    const many = Array.from({ length: 101 }, (_, i) => report(ORG, `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`));
    const { sb } = fake({ site_directory: sites, daily_report_status: many });
    const r = await reportStatus(sb, ORG, { date: "2026-11-30" });
    expect(r).toMatchObject({ truncated: true, not_filed: null });
    expect("reports" in r && r.reports).toHaveLength(100);
  });

  it("is a plain failure, not an empty answer, when the read fails", async () => {
    const { sb } = fake({ site_directory: sites }, "daily_report_status");
    expect(await reportStatus(sb, ORG, { date: "2026-11-30" })).toHaveProperty("error");
  });
});

describe("attendanceDays", () => {
  const day = (org: string, site: string, date: string, status: string, ot = 0) => ({
    org_id: org, site_id: site, work_date: date, status, overtime_hours: ot
  });
  const data = [
    day(ORG, SITE_A, "2026-11-29", "present", 2),
    day(ORG, SITE_A, "2026-11-30", "present", 1.5),
    day(ORG, SITE_A, "2026-11-30", "half_day"),
    day(ORG, SITE_B, "2026-11-30", "absent"),
    day(OTHER_ORG, FOREIGN_SITE, "2026-11-30", "present")
  ];

  it("sums a range into one small row per site", async () => {
    const { sb } = fake({ site_directory: sites, approved_attendance_days: data });
    const r = await attendanceDays(sb, ORG, { from: "2026-11-29", to: "2026-11-30" });
    expect("sites" in r && r.sites).toEqual([
      { site: "Andheri", days_recorded: 2, overtime_hours: 3.5, present: 2, half_day: 1, absent: 0, leave: 0 },
      { site: "Borivali", days_recorded: 1, overtime_hours: 0, present: 0, half_day: 0, absent: 1, leave: 0 }
    ]);
  });

  it("defaults to one day and never shows the other organisation", async () => {
    const { sb, calls } = fake({ site_directory: sites, approved_attendance_days: data });
    const r = await attendanceDays(sb, ORG, { from: "2026-11-30" });
    expect(JSON.stringify(r)).not.toContain("Rival");
    expect(calls.every((c) => c.eq.org_id === ORG)).toBe(true);
  });

  it("returns nothing for a site of another organisation", async () => {
    const { sb } = fake({ site_directory: sites, approved_attendance_days: data });
    expect(await attendanceDays(sb, ORG, { from: "2026-11-30", site_id: FOREIGN_SITE })).toMatchObject({ sites: [] });
  });

  it("refuses a range over 31 days, a backwards range and a bad date", async () => {
    const { sb, calls } = fake({});
    expect(await attendanceDays(sb, ORG, { from: "2026-10-01", to: "2026-11-30" })).toHaveProperty("error");
    expect(await attendanceDays(sb, ORG, { from: "2026-11-30", to: "2026-11-01" })).toHaveProperty("error");
    expect(await attendanceDays(sb, ORG, { from: "yesterday" })).toHaveProperty("error");
    expect(calls).toHaveLength(0);
  });

  it("fails on a status it does not know instead of dropping the row", async () => {
    const { sb } = fake({ site_directory: sites, approved_attendance_days: [day(ORG, SITE_A, "2026-11-30", "sleeping")] });
    expect(await attendanceDays(sb, ORG, { from: "2026-11-30" })).toHaveProperty("error");
  });
});

describe("materialBalances", () => {
  const m = (org: string, site: string, name: string, balance: number, threshold: number | null) => ({
    org_id: org, site_id: site, name, unit: "bag", balance, low_stock_threshold: threshold
  });
  const data = [
    m(ORG, SITE_A, "Sand", 500, 100),
    m(ORG, SITE_A, "Cement", 40, 50),
    m(ORG, SITE_B, "Steel", -3, null),
    m(OTHER_ORG, FOREIGN_SITE, "Rival cement", 1, 50)
  ];

  it("lists negative stock first, then low, then ok", async () => {
    const { sb } = fake({ site_directory: sites, material_balances: data });
    const r = await materialBalances(sb, ORG, {});
    expect("materials" in r && r.materials.map((x) => [x.material, x.stock])).toEqual([["Steel", "negative"], ["Cement", "low"], ["Sand", "ok"]]);
  });

  it("returns only what needs attention when asked", async () => {
    const { sb } = fake({ site_directory: sites, material_balances: data });
    const r = await materialBalances(sb, ORG, { low_only: true });
    expect("materials" in r && r.materials.map((x) => x.material)).toEqual(["Steel", "Cement"]);
    expect(r).toMatchObject({ matching: 2, truncated: false });
  });

  it("never shows the other organisation, and a foreign site gives nothing", async () => {
    const { sb, calls } = fake({ site_directory: sites, material_balances: data });
    expect(JSON.stringify(await materialBalances(sb, ORG, {}))).not.toContain("Rival");
    expect(await materialBalances(sb, ORG, { site_id: FOREIGN_SITE })).toMatchObject({ materials: [] });
    expect(calls.every((c) => c.eq.org_id === ORG)).toBe(true);
  });

  it("refuses a low_only that is not true or false", async () => {
    const { sb, calls } = fake({});
    expect(await materialBalances(sb, ORG, { low_only: "yes" })).toHaveProperty("error");
    expect(calls).toHaveLength(0);
  });
});

describe("wageDays", () => {
  const periods = [
    { org_id: ORG, id: "00000000-0000-4000-8000-000000000001", start_date: "2026-10-01", end_date: "2026-10-31", status: "locked" },
    { org_id: ORG, id: PERIOD, start_date: "2026-11-01", end_date: "2026-11-30", status: "draft" },
    { org_id: OTHER_ORG, id: FOREIGN_PERIOD, start_date: "2026-12-01", end_date: "2026-12-31", status: "draft" }
  ];
  const line = (org: string, period: string, site: string, days: number, ot: number) => ({
    org_id: org, period_id: period, site_id: site, payable_days: days, overtime_hours: ot
  });
  const summary = [
    line(ORG, PERIOD, SITE_A, 20, 4),
    line(ORG, PERIOD, SITE_A, 18.5, 0),
    line(ORG, PERIOD, SITE_B, 10, 2.25),
    line(OTHER_ORG, FOREIGN_PERIOD, FOREIGN_SITE, 99, 99)
  ];

  it("sums the newest period per site, in days and hours only", async () => {
    const { sb } = fake({ site_directory: sites, wage_periods: periods, wage_summary_by_site: summary });
    expect(await wageDays(sb, ORG, {})).toMatchObject({
      period: { start_date: "2026-11-01", end_date: "2026-11-30", status: "draft" },
      sites: [
        { site: "Andheri", payable_days: 38.5, overtime_hours: 4 },
        { site: "Borivali", payable_days: 10, overtime_hours: 2.25 }
      ]
    });
  });

  it("gives nothing for a period of another organisation", async () => {
    const { sb, calls } = fake({ site_directory: sites, wage_periods: periods, wage_summary_by_site: summary });
    expect(await wageDays(sb, ORG, { period_id: FOREIGN_PERIOD })).toMatchObject({ period: null, sites: [] });
    expect(calls.every((c) => c.eq.org_id === ORG)).toBe(true);
  });

  it("says there is no period yet instead of failing", async () => {
    const { sb } = fake({ site_directory: sites });
    expect(await wageDays(sb, ORG, {})).toMatchObject({ period: null, sites: [] });
  });

  it("refuses a period id that is not an id", async () => {
    const { sb, calls } = fake({});
    expect(await wageDays(sb, ORG, { period_id: "latest" })).toHaveProperty("error");
    expect(calls).toHaveLength(0);
  });
});
