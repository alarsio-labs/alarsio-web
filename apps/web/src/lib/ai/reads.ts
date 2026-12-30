import type { SupabaseClient } from "@supabase/supabase-js";
import { readAll } from "../app/read-all";
import { istToday } from "../attendance/time";
import { UUID } from "../uuid";

// The four reads an owner's question may use (ADR-064). Each runs as the signed-in
// owner over a published view, so RLS decides every row. The organisation is passed
// by the route after the owner check; the model never supplies it. Args come from the
// model, so each read checks its own. Results are small and flat: counts and flags,
// never report text, and `truncated` says when a cap cut the list.

export type Failure = { error: string };
type Rec = Record<string, unknown>;
type Site = { id: string; name: string; status: string };

const SITE_LIMIT = 500;
const REPORT_CAP = 100;
const DAY_ROW_LIMIT = 5000;
const SITE_ROWS_CAP = 50;
const MATERIAL_READ = 500;
const MATERIAL_CAP = 50;
const MAX_DAYS = 31;

const READ_FAILED: Failure = { error: "The data could not be read right now." };
const SITE_HELP = "site_id must be a site id taken from an earlier result.";
const DATE_HELP = "Dates must look like 2026-11-30.";

const rec = (v: unknown): v is Rec => typeof v === "object" && v !== null;
const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const isDate = (v: unknown): v is string =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
const num = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN);
const round2 = (n: number) => Math.round(n * 100) / 100;
const fail = (error: string): Failure => ({ error });

// Every row is an object, or the read counts as failed: a row we cannot read is not an empty one.
async function rows(query: PromiseLike<{ data: unknown; error: unknown }>): Promise<Rec[] | null> {
  const { data, error } = await query;
  return error || !Array.isArray(data) || !data.every(rec) ? null : data;
}

// Maps each row, or null when any row does not have the shape we expect.
function all<T>(list: Rec[], pick: (r: Rec) => T | null): T[] | null {
  const out: T[] = [];
  for (const r of list) {
    const v = pick(r);
    if (v === null) return null;
    out.push(v);
  }
  return out;
}

async function siteList(sb: SupabaseClient, org: string): Promise<Site[] | null> {
  const list = await rows(sb.from("site_directory").select("id, name, status").eq("org_id", org).order("name").order("id").limit(SITE_LIMIT));
  return list && all(list, (r) => (typeof r.id === "string" && typeof r.name === "string" && typeof r.status === "string" ? { id: r.id, name: r.name, status: r.status } : null));
}

const nameOf = (sites: Site[]) => {
  const names = new Map(sites.map((s) => [s.id, s.name]));
  return (id: string) => names.get(id) ?? "unknown site";
};

// An optional site id: absent is "every site", present must be an id.
const siteArg = (a: Rec) => (a.site_id === undefined || a.site_id === null ? null : isUuid(a.site_id) ? a.site_id : undefined);

// ---------------------------------------------------------------- daily reports

export type ReportStatusResult = {
  date: string;
  reports: { site: string; status: string; headcount: number | null; serious_blocker: boolean; safety_incident: boolean }[];
  // Active sites with no report that day; null when it cannot be said (one site asked for, or a cut list).
  not_filed: string[] | null;
  truncated: boolean;
};

export async function reportStatus(sb: SupabaseClient, org: string, args: Rec): Promise<ReportStatusResult | Failure> {
  const date = args.date ?? istToday(new Date());
  const site = siteArg(args);
  if (!isDate(date)) return fail(DATE_HELP);
  if (site === undefined) return fail(SITE_HELP);

  let q = sb
    .from("daily_report_status")
    .select("site_id, status, headcount, serious_blocker, safety_incident")
    .eq("org_id", org)
    .eq("report_date", date)
    .order("site_id")
    .limit(REPORT_CAP + 1);
  if (site) q = q.eq("site_id", site);
  const [sites, list] = await Promise.all([siteList(sb, org), rows(q)]);
  if (!sites || !list) return READ_FAILED;

  const name = nameOf(sites);
  const found = all(list, (r) =>
    typeof r.site_id === "string" && typeof r.status === "string" &&
    (r.headcount === null || typeof r.headcount === "number") &&
    typeof r.serious_blocker === "boolean" && typeof r.safety_incident === "boolean"
      ? { id: r.site_id, site: name(r.site_id), status: r.status, headcount: r.headcount, serious_blocker: r.serious_blocker, safety_incident: r.safety_incident }
      : null
  );
  if (!found) return READ_FAILED;

  const truncated = found.length > REPORT_CAP;
  const shown = found.slice(0, REPORT_CAP);
  const filed = new Set(shown.map((r) => r.id));
  return {
    date,
    reports: shown.map((r) => ({ site: r.site, status: r.status, headcount: r.headcount, serious_blocker: r.serious_blocker, safety_incident: r.safety_incident })),
    not_filed: site || truncated ? null : sites.filter((s) => s.status === "active" && !filed.has(s.id)).map((s) => s.name),
    truncated
  };
}

// ----------------------------------------------------------------- attendance

const DAY_STATUSES = ["present", "half_day", "absent", "leave"] as const;
type DayStatus = (typeof DAY_STATUSES)[number];

export type AttendanceResult = {
  from: string;
  to: string;
  note: string;
  sites: ({ site: string; days_recorded: number; overtime_hours: number } & Record<DayStatus, number>)[];
  truncated: boolean;
};

export async function attendanceDays(sb: SupabaseClient, org: string, args: Rec): Promise<AttendanceResult | Failure> {
  const from = args.from ?? args.to ?? istToday(new Date());
  const to = args.to ?? from;
  const site = siteArg(args);
  if (!isDate(from) || !isDate(to)) return fail(DATE_HELP);
  if (site === undefined) return fail(SITE_HELP);
  const span = (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;
  if (span < 1 || span > MAX_DAYS) return fail(`The range must be 1 to ${MAX_DAYS} days, with from before to.`);

  const query = () => {
    const q = sb
      .from("approved_attendance_days")
      .select("site_id, work_date, status, overtime_hours")
      .eq("org_id", org)
      .gte("work_date", from)
      .lte("work_date", to)
      .order("work_date")
      .order("site_id")
      .order("entry_id");
    return site ? q.eq("site_id", site) : q;
  };
  const [sites, list] = await Promise.all([siteList(sb, org), rows(readAll((a, b) => query().range(a, b), DAY_ROW_LIMIT + 1))]);
  if (!sites || !list) return READ_FAILED;

  const entries = all(list, (r) => {
    const status = DAY_STATUSES.find((s) => s === r.status);
    const hours = num(r.overtime_hours);
    return typeof r.site_id === "string" && typeof r.work_date === "string" && status && !Number.isNaN(hours)
      ? { site: r.site_id, date: r.work_date, status, hours }
      : null;
  });
  if (!entries) return READ_FAILED;

  const rowsCut = entries.length > DAY_ROW_LIMIT;
  const bySite = new Map<string, { dates: Set<string>; counts: Record<DayStatus, number>; hours: number }>();
  for (const e of entries.slice(0, DAY_ROW_LIMIT)) {
    const s = bySite.get(e.site) ?? { dates: new Set<string>(), counts: { present: 0, half_day: 0, absent: 0, leave: 0 }, hours: 0 };
    s.dates.add(e.date);
    s.counts[e.status] += 1;
    s.hours += e.hours;
    bySite.set(e.site, s);
  }
  const name = nameOf(sites);
  const grouped = [...bySite]
    .map(([id, s]) => ({ site: name(id), days_recorded: s.dates.size, overtime_hours: round2(s.hours), ...s.counts }))
    .sort((a, b) => a.site.localeCompare(b.site));
  return {
    from,
    to,
    note: "Counts are worker-days from approved attendance only. A day not yet approved is not included.",
    sites: grouped.slice(0, SITE_ROWS_CAP),
    truncated: rowsCut || grouped.length > SITE_ROWS_CAP
  };
}

// ------------------------------------------------------------------ materials

export type MaterialsResult = {
  materials: { site: string; material: string; unit: string; balance: number; low_stock_threshold: number | null; stock: "negative" | "low" | "ok" }[];
  matching: number;
  truncated: boolean;
};

export async function materialBalances(sb: SupabaseClient, org: string, args: Rec): Promise<MaterialsResult | Failure> {
  const site = siteArg(args);
  if (site === undefined) return fail(SITE_HELP);
  if (args.low_only !== undefined && typeof args.low_only !== "boolean") return fail("low_only must be true or false.");

  let q = sb
    .from("material_balances")
    .select("site_id, name, unit, balance, low_stock_threshold")
    .eq("org_id", org)
    .order("site_id")
    .order("name")
    .limit(MATERIAL_READ + 1);
  if (site) q = q.eq("site_id", site);
  const [sites, list] = await Promise.all([siteList(sb, org), rows(q)]);
  if (!sites || !list) return READ_FAILED;

  const name = nameOf(sites);
  const found = all(list, (r) => {
    const balance = num(r.balance);
    const threshold = r.low_stock_threshold === null ? null : num(r.low_stock_threshold);
    if (typeof r.site_id !== "string" || typeof r.name !== "string" || typeof r.unit !== "string" || Number.isNaN(balance) || Number.isNaN(threshold)) return null;
    const stock = balance < 0 ? "negative" : threshold !== null && balance <= threshold ? "low" : "ok";
    return { site: name(r.site_id), material: r.name, unit: r.unit, balance, low_stock_threshold: threshold, stock } as const;
  });
  if (!found) return READ_FAILED;

  const rank = { negative: 0, low: 1, ok: 2 } as const;
  const wanted = (args.low_only === true ? found.filter((m) => m.stock !== "ok") : found).sort((a, b) => rank[a.stock] - rank[b.stock]);
  return {
    materials: wanted.slice(0, MATERIAL_CAP),
    matching: wanted.length,
    truncated: found.length > MATERIAL_READ || wanted.length > MATERIAL_CAP
  };
}

// ---------------------------------------------------------------------- wages

export type WageDaysResult = {
  period: { start_date: string; end_date: string; status: string } | null;
  note: string;
  sites: { site: string; payable_days: number; overtime_hours: number }[];
  truncated: boolean;
};

// Days and hours only, never rupees. The period is the one asked for, else the newest.
export async function wageDays(sb: SupabaseClient, org: string, args: Rec): Promise<WageDaysResult | Failure> {
  if (args.period_id !== undefined && args.period_id !== null && !isUuid(args.period_id)) return fail("period_id must be a period id from an earlier result.");
  const note = "Payable days and overtime hours per site for one wage period. No amounts.";

  const periods = sb.from("wage_periods").select("id, start_date, end_date, status").eq("org_id", org);
  const found = await rows(args.period_id ? periods.eq("id", args.period_id).limit(1) : periods.order("start_date", { ascending: false }).limit(1));
  if (!found) return READ_FAILED;
  const p = found[0];
  if (!p) return { period: null, note, sites: [], truncated: false };
  if (typeof p.id !== "string" || typeof p.start_date !== "string" || typeof p.end_date !== "string" || typeof p.status !== "string") return READ_FAILED;

  const [sites, list] = await Promise.all([
    siteList(sb, org),
    rows(
      readAll(
        (a, b) =>
          sb
            .from("wage_summary_by_site")
            .select("site_id, payable_days, overtime_hours")
            .eq("org_id", org)
            .eq("period_id", p.id)
            .order("site_id")
            .order("worker_id")
            .range(a, b),
        DAY_ROW_LIMIT + 1
      )
    )
  ]);
  if (!sites || !list) return READ_FAILED;

  const lines = all(list, (r) => {
    const days = num(r.payable_days);
    const hours = num(r.overtime_hours);
    return typeof r.site_id === "string" && !Number.isNaN(days) && !Number.isNaN(hours) ? { site: r.site_id, days, hours } : null;
  });
  if (!lines) return READ_FAILED;

  const totals = new Map<string, { days: number; hours: number }>();
  for (const l of lines.slice(0, DAY_ROW_LIMIT)) {
    const t = totals.get(l.site) ?? { days: 0, hours: 0 };
    totals.set(l.site, { days: t.days + l.days, hours: t.hours + l.hours });
  }
  const name = nameOf(sites);
  const grouped = [...totals]
    .map(([id, t]) => ({ site: name(id), payable_days: round2(t.days), overtime_hours: round2(t.hours) }))
    .sort((a, b) => a.site.localeCompare(b.site));
  return {
    period: { start_date: p.start_date, end_date: p.end_date, status: p.status },
    note,
    sites: grouped.slice(0, SITE_ROWS_CAP),
    truncated: lines.length > DAY_ROW_LIMIT || grouped.length > SITE_ROWS_CAP
  };
}
