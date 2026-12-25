import { strFromU8, unzipSync } from "fflate";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

type Row = Record<string, unknown>;

const ORG = "11111111-1111-4111-8111-111111111111";
const SITE = "22222222-2222-4222-8222-222222222222";

// What RLS would return to the signed-in user, per view.
let tables: Record<string, Row[]>;
let failing: string | null;
let canView: boolean;

function read(table: string) {
  const filters: ((r: Row) => boolean)[] = [];
  let sortBy = "";
  let limit = 1000;
  const rows = () =>
    (tables[table] ?? [])
      .filter((r) => filters.every((f) => f(r)))
      .sort((a, b) => String(a[sortBy]).localeCompare(String(b[sortBy])))
      .slice(0, limit);
  const answer = () => (failing === table ? { data: null, error: { code: "x" } } : { data: rows(), error: null });
  const query = {
    select: () => query,
    eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), query),
    gt: (c: string, v: string) => (filters.push((r) => String(r[c]) > v), query),
    gte: (c: string, v: string) => (filters.push((r) => String(r[c]) >= v), query),
    lte: (c: string, v: string) => (filters.push((r) => String(r[c]) <= v), query),
    order: (c: string) => ((sortBy = c), query),
    limit: (n: number) => ((limit = n), query),
    maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
    then: (done: (v: unknown) => unknown) => Promise.resolve(answer()).then(done)
  };
  return query;
}

vi.mock("@/lib/supabase/server", () => ({
  supabaseServer: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u" } } }) },
    rpc: async () => ({ data: canView }),
    from: read
  })
}));

const get = (query: string) => GET(new NextRequest(`http://localhost/attendance/register?${query}`));
const QUERY = `org=${ORG}&site=${SITE}&month=2026-12`;

/** `workers` workers, each present with one hour of overtime on 30 days of December. */
function seed(workers: number) {
  tables = {
    site_directory: [{ id: SITE, org_id: ORG, name: "Tower A" }],
    worker_roster: Array.from({ length: workers }, (_, w) => ({
      assignment_id: `a${w}`, org_id: ORG, site_id: SITE, worker_id: `w${w}`, worker_code: `W-${w}`,
      name: `Worker ${w}`, trade: null, assigned_at: "2026-11-01T04:00:00Z", unassigned_at: null
    })),
    attendance_month_entries: Array.from({ length: workers * 30 }, (_, i) => ({
      entry_id: `e${String(i).padStart(6, "0")}`, org_id: ORG, site_id: SITE, worker_id: `w${i % workers}`,
      work_date: `2026-12-${String(Math.floor(i / workers) + 1).padStart(2, "0")}`,
      status: "present", overtime_hours: 1, day_status: "approved"
    }))
  };
}

async function sheet(res: Response) {
  const files = unzipSync(new Uint8Array(await res.arrayBuffer()));
  return strFromU8(files["xl/worksheets/sheet1.xml"] as Uint8Array);
}

beforeEach(() => {
  seed(2);
  failing = null;
  canView = true;
});

describe("GET /attendance/register", () => {
  it("gives an Excel file named after the site and month", async () => {
    const res = await get(QUERY);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toContain('filename="attendance-tower-a-2026-12.xlsx"');
    expect(await sheet(res)).toContain("Worker 1");
  });

  it("is not there for a user who cannot see the site", async () => {
    tables.site_directory = [];
    expect((await get(QUERY)).status).toBe(404);
  });

  it("is not there for a role that cannot view wages", async () => {
    canView = false;
    expect((await get(QUERY)).status).toBe(404);
  });

  it("refuses a bad month or id", async () => {
    expect((await get(`org=${ORG}&site=${SITE}&month=2026-13`)).status).toBe(404);
    expect((await get(`org=${ORG}&site=nope&month=2026-12`)).status).toBe(404);
  });

  it("reads past the server's 1000 row cap", async () => {
    seed(80); // 2400 marks
    const xml = await sheet(await get(QUERY));
    // The totals row: 2400 days present and 2400 overtime hours.
    expect(xml.match(/<v>2400<\/v>/g)).toHaveLength(2);
  });

  it("gives no file when a read fails or a row cannot be read", async () => {
    failing = "attendance_month_entries";
    expect((await get(QUERY)).status).toBe(500);
    failing = null;
    tables.attendance_month_entries![0]!.status = "unknown";
    expect((await get(QUERY)).status).toBe(500);
  });
});
