import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  calls: [] as { fn: string; args: Record<string, unknown> }[],
  rpcResult: { error: null } as { error: { code?: string } | null },
  original: { data: null } as { data: unknown },
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  supabaseServer: async () => ({
    rpc: async (fn: string, args: Record<string, unknown>) => {
      db.calls.push({ fn, args });
      return db.rpcResult;
    },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => db.original }) }) }),
  }),
}));

const { recordPayment, cancelPayment } = await import("./actions");

const ORG = "aaaaaaaa-0000-4000-8000-000000000001";
const SITE = "51000000-0000-4000-8000-000000000001";
const GANG = "c1000000-0000-4000-8000-000000000001";
const PAYMENT = "e1000000-0000-4000-8000-000000000001";
const REVERSAL = "e2000000-0000-4000-8000-000000000002";
const BACK = `/wages/contractors?org=${ORG}`;

const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};
const record = (over: Record<string, string> = {}) =>
  form({ org_id: ORG, payment_id: PAYMENT, contractor_id: GANG, site_id: SITE, amount: "1500.50", paid_on: "2026-12-01", note: "", ...over });
// The mocked redirect throws, as the real one does. Returns where it went.
const redirectOf = async (run: () => Promise<void>) => {
  try {
    await run();
  } catch (e) {
    return (e as Error).message.replace("REDIRECT ", "");
  }
  return null;
};

beforeEach(() => {
  db.calls = [];
  db.rpcResult = { error: null };
  db.original = { data: { site_id: SITE, entry_date: "2026-12-01", amount_paise: 150050 } };
});

describe("contractor payments (ADR-091)", () => {
  it("records a payment in whole paise", async () => {
    expect(await redirectOf(() => recordPayment(record()))).toBe(`${BACK}&saved=1`);
    expect(db.calls).toEqual([
      {
        fn: "record_contractor_payment",
        args: { p_id: PAYMENT, p_site_id: SITE, p_contractor_id: GANG, p_entry_date: "2026-12-01", p_amount_paise: 150050, p_note: null },
      },
    ]);
  });

  it("calls nothing for a bad amount or a missing contractor", async () => {
    expect(await redirectOf(() => recordPayment(record({ amount: "0" })))).toBe(`${BACK}&error=advance_amount`);
    expect(await redirectOf(() => recordPayment(record({ contractor_id: "" })))).toBe(`${BACK}&error=contractor_payment_rule`);
    expect(db.calls).toEqual([]);
  });

  it("says when the database refuses the caller", async () => {
    db.rpcResult = { error: { code: "42501" } };
    expect(await redirectOf(() => recordPayment(record()))).toBe(`${BACK}&error=contractor_payment_forbidden`);
  });

  it("cancels with a cash book reversal that repeats the payment", async () => {
    const cancel = form({ org_id: ORG, payment_id: PAYMENT, reversal_id: REVERSAL });
    expect(await redirectOf(() => cancelPayment(cancel))).toBe(`${BACK}&saved=1`);
    expect(db.calls[0]).toMatchObject({
      fn: "apply_cash_entry",
      args: { p_id: REVERSAL, p_reverses_id: PAYMENT, p_amount_paise: 150050, p_category: "wages", p_source: "office" },
    });
  });

  it("cancels nothing when the payment cannot be read", async () => {
    db.original = { data: null };
    const cancel = form({ org_id: ORG, payment_id: PAYMENT, reversal_id: REVERSAL });
    expect(await redirectOf(() => cancelPayment(cancel))).toBe(`${BACK}&error=contractor_payment_rule`);
    expect(db.calls).toEqual([]);
  });
});
