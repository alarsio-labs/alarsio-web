import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  calls: [] as { fn: string; args: Record<string, unknown> }[],
  rpcResult: { error: null } as { error: { code?: string } | null },
  revalidated: [] as string[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: (p: string) => db.revalidated.push(p) }));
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
  }),
}));

const { markPaid, declineRequest, undoPayment } = await import("./actions");

const ORG = "aaaaaaaa-0000-4000-8000-000000000001";
const REQUEST = "d1000000-0000-4000-8000-000000000001";
const BACK = `/payments?org=${ORG}`;

const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};
const paid = (over: Record<string, string> = {}) =>
  form({ org_id: ORG, request_id: REQUEST, paid_on: "2026-12-17", source: "office", ...over });
const decline = (over: Record<string, string> = {}) =>
  form({ org_id: ORG, request_id: REQUEST, reason: "  Not agreed  ", ...over });
const undo = (over: Record<string, string> = {}) => form({ org_id: ORG, request_id: REQUEST, ...over });
// The mocked redirect throws, as the real one does. Returns where it went.
const redirectOf = async (run: () => Promise<void>) => {
  try {
    await run();
  } catch (e) {
    const message = (e as Error).message;
    if (message.startsWith("REDIRECT ")) return message.slice("REDIRECT ".length);
    throw e;
  }
  return null;
};

beforeEach(() => {
  db.calls = [];
  db.revalidated = [];
  db.rpcResult = { error: null };
});

describe("markPaid", () => {
  it("calls the review function with the day and the tag, and shows Saved", async () => {
    expect(await redirectOf(() => markPaid(paid({ source: "site" })))).toBe(`${BACK}&saved=1`);
    expect(db.calls).toEqual([
      {
        fn: "review_payment_request",
        args: { p_request_id: REQUEST, p_decision: "paid", p_source: "site", p_paid_on: "2026-12-17" },
      },
    ]);
    expect(db.revalidated).toEqual(["/payments"]);
  });

  it.each([
    [{ paid_on: "2099-01-01" }, "payment_date"],
    [{ paid_on: "" }, "payment_date"],
    [{ source: "bank" }, "payment_source"],
  ])("stops a bad form %j before the database", async (over, code) => {
    expect(await redirectOf(() => markPaid(paid(over)))).toBe(`${BACK}&error=${code}`);
    expect(db.calls).toEqual([]);
  });

  it("sends a bad org or request id to the dashboard", async () => {
    expect(await redirectOf(() => markPaid(paid({ org_id: "nope" })))).toBe("/dashboard");
    expect(await redirectOf(() => markPaid(paid({ request_id: "" })))).toBe("/dashboard");
    expect(db.calls).toEqual([]);
  });

  it.each([
    ["42501", "payment_forbidden"],
    ["55000", "payment_decided"],
    ["23514", "payment_overpay"],
    ["22023", "payment_date"],
    ["PS410", "payment_backdated"],
    ["XX000", "generic"],
  ])("shows a fixed message for SQLSTATE %s", async (state, code) => {
    db.rpcResult = { error: { code: state } };
    expect(await redirectOf(() => markPaid(paid()))).toBe(`${BACK}&error=${code}`);
    expect(db.revalidated).toEqual([]);
  });
});

describe("declineRequest", () => {
  it("sends the trimmed reason", async () => {
    expect(await redirectOf(() => declineRequest(decline()))).toBe(`${BACK}&saved=1`);
    expect(db.calls).toEqual([
      { fn: "review_payment_request", args: { p_request_id: REQUEST, p_decision: "declined", p_reason: "Not agreed" } },
    ]);
  });

  it.each([[{ reason: "   " }], [{ reason: "a".repeat(1001) }]])("refuses a bad reason %j", async (over) => {
    expect(await redirectOf(() => declineRequest(decline(over)))).toBe(`${BACK}&error=payment_reason`);
    expect(db.calls).toEqual([]);
  });
});

describe("undoPayment", () => {
  it("asks the database to undo the request", async () => {
    expect(await redirectOf(() => undoPayment(undo()))).toBe(`${BACK}&saved=1`);
    expect(db.calls).toEqual([{ fn: "undo_payment_request", args: { p_request_id: REQUEST } }]);
  });

  it("shows a fixed message when the database refuses", async () => {
    db.rpcResult = { error: { code: "55000" } };
    expect(await redirectOf(() => undoPayment(undo()))).toBe(`${BACK}&error=payment_decided`);
  });
});
