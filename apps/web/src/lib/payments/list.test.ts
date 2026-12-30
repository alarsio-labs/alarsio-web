import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { PAYMENT_LIMIT, readPaymentList } from "./list";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SITE = uuid(1);
const PARTY = uuid(2);

const request = (n: number, status: string, note: string) => ({
  id: uuid(100 + n),
  site_id: SITE,
  party_id: PARTY,
  amount_paise: 100,
  note,
  status,
  requested_at: new Date(Date.UTC(2026, 0, 1) + n * 60_000).toISOString(),
  reviewed_at: null,
  reason: null,
  requested_by: null
});

// Like PostgREST: a request returns at most 1000 rows, whatever it asks for.
function fake(requests: ReturnType<typeof request>[]) {
  const from = (table: string) => {
    let rows: Record<string, unknown>[] =
      table === "parties" ? [{ id: PARTY, name: "Verma Steel" }] : table === "site_directory" ? [{ id: SITE, name: "Andheri", status: "active" }] : [...requests];
    let start = 0;
    let max = 1000;
    let newestFirst = false;
    const b = {
      select: () => b,
      eq: (c: string, v: unknown) => (c === "status" && (rows = rows.filter((r) => r[c] === v)), b),
      neq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] !== v)), b),
      gte: () => b,
      lte: () => b,
      order: (c: string, o?: { ascending: boolean }) => (c === "requested_at" && (newestFirst = o?.ascending === false), b),
      limit: (n: number) => ((max = Math.min(n, 1000)), b),
      range: (a: number, z: number) => ((start = a), (max = Math.min(z - a + 1, 1000)), b),
      then: (ok: (v: unknown) => unknown, no?: (e: unknown) => unknown) => {
        const sorted = newestFirst ? [...rows].reverse() : rows;
        return Promise.resolve({ data: sorted.slice(start, start + max), error: null }).then(ok, no);
      }
    };
    return b;
  };
  return { from } as unknown as SupabaseClient;
}

const filters = (q: string) => ({ from: "", to: "", person: "", q });
const history = (size: number) => Array.from({ length: size }, (_, n) => request(n, "paid", n === 0 ? "scaffolding" : "cement"));

describe("readPaymentList", () => {
  it("finds a match older than the rows the page shows", async () => {
    const list = await readPaymentList(fake(history(1500)), uuid(9), filters("scaffolding"), null);
    expect(list.decided.map((r) => r.note)).toEqual(["scaffolding"]);
    expect(list.capped).toBe(false);
  });

  it("shows only the newest matches and says so", async () => {
    const list = await readPaymentList(fake(history(1500)), uuid(9), filters("cement"), null);
    expect(list.decided).toHaveLength(PAYMENT_LIMIT);
    expect(list.capped).toBe(true);
    expect(list.dropped).toBe(0);
  });

  it("reads only the newest rows without a search", async () => {
    const list = await readPaymentList(fake(history(1500)), uuid(9), filters(""), null);
    expect(list.decided).toHaveLength(PAYMENT_LIMIT);
    expect(list.capped).toBe(true);
  });
});
