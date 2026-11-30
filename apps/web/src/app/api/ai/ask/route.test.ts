import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";

vi.mock("server-only", () => ({}));

// No test here makes a real model call: the model is a fake and Supabase is a stand-in.
const state = vi.hoisted(() => ({
  on: true,
  model: null as null | ((req: unknown, signal: AbortSignal) => Promise<unknown>),
  sb: null as unknown
}));
vi.mock("@/lib/flags", () => ({ isOn: () => state.on }));
vi.mock("@/lib/ai/client", () => ({ anthropicModel: () => state.model }));
vi.mock("@/lib/supabase/server", () => ({ supabaseServer: async () => state.sb }));

import { GET, POST } from "./route";

const ORG = "aaaaaaaa-0000-0000-0000-000000000001";
const OTHER = "bbbbbbbb-0000-0000-0000-000000000002";
const SITE = "cccccccc-0000-0000-0000-000000000003";

type World = { user?: boolean; member?: boolean; owner?: boolean; limit?: "PT429" | "XX000" };

// Records every table read, every filter and every rpc, so a test can say what was NOT touched.
function fakeSupabase({ user = true, member = true, owner = true, limit }: World = {}) {
  const tables: string[] = [];
  const eqs: [string, unknown][] = [];
  const rpcs: string[] = [];
  const sb = {
    auth: { getUser: async () => ({ data: { user: user ? { id: "u1" } : null } }) },
    from(table: string) {
      tables.push(table);
      const q: Record<string, unknown> = {
        select: () => q,
        eq: (col: string, val: unknown) => (eqs.push([col, val]), q),
        gte: () => q,
        lte: () => q,
        order: () => q,
        limit: () => q,
        maybeSingle: async () => ({ data: member ? { id: ORG, name: "Org A" } : null, error: null }),
        then: (done: (r: unknown) => unknown) => done({ data: [], error: null })
      };
      return q;
    },
    rpc: async (name: string) => {
      rpcs.push(name);
      if (name === "is_org_owner") return { data: owner, error: null };
      return { data: null, error: limit ? { code: limit } : null };
    }
  };
  return { sb, tables, eqs, rpcs };
}

const text = (t: string) => ({ content: [{ type: "text", text: t }], stop_reason: "end_turn" });
const tool = (name: string, input: unknown) => ({
  content: [{ type: "tool_use", id: "t1", name, input }],
  stop_reason: "tool_use"
});

function setup(world: World = {}, replies: unknown[] = [text("Two sites filed.")]) {
  const w = fakeSupabase(world);
  state.sb = w.sb;
  const queue = [...replies];
  const model = vi.fn<(req: unknown, signal: AbortSignal) => Promise<unknown>>(async () => queue.shift() ?? text("done"));
  state.model = model;
  return { ...w, model };
}

const ask = (body: unknown, headers: Record<string, string> = {}) =>
  POST(
    new NextRequest("http://localhost/api/ai/ask", {
      method: "POST",
      headers: { origin: "http://localhost", "content-type": "application/json", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body)
    })
  );

const valid = { org: ORG, question: "aaj kitne log site pe the?" };

beforeEach(() => {
  state.on = true;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("who may ask", () => {
  it("refuses a GET", () => {
    expect(GET().status).toBe(405);
  });

  it("refuses a missing or foreign Origin before anything else", async () => {
    const { model, rpcs } = setup();
    expect((await ask(valid, { origin: "" })).status).toBe(403);
    expect((await ask(valid, { origin: "https://evil.example" })).status).toBe(403);
    expect(model).not.toHaveBeenCalled();
    expect(rpcs).toEqual([]);
  });

  it("refuses a body that is not JSON", async () => {
    const { model } = setup();
    expect((await ask(valid, { "content-type": "text/plain" })).status).toBe(415);
    expect((await ask("not json")).status).toBe(400);
    expect(model).not.toHaveBeenCalled();
  });

  it("refuses a bad org or a question of the wrong length", async () => {
    const { model } = setup();
    expect((await ask({ org: "nope", question: "hi" })).status).toBe(400);
    expect((await ask({ org: ORG, question: "   " })).status).toBe(400);
    expect((await ask({ org: ORG, question: "x".repeat(501) })).status).toBe(400);
    expect((await ask({ org: ORG, question: 7 })).status).toBe(400);
    expect(model).not.toHaveBeenCalled();
  });

  it("answers 401 when signed out, without calling the model", async () => {
    const { model, tables } = setup({ user: false });
    expect((await ask(valid)).status).toBe(401);
    expect(model).not.toHaveBeenCalled();
    expect(tables).toEqual([]);
  });

  it("answers 403 to a user who is not a member, and counts nothing", async () => {
    const { model, rpcs } = setup({ member: false, owner: false });
    expect((await ask(valid)).status).toBe(403);
    expect(model).not.toHaveBeenCalled();
    expect(rpcs).not.toContain("enforce_rate_limit");
  });

  it("answers 403 to a member who is not the owner", async () => {
    const { model, rpcs } = setup({ owner: false });
    expect((await ask(valid)).status).toBe(403);
    expect(model).not.toHaveBeenCalled();
    expect(rpcs).not.toContain("enforce_rate_limit");
  });

  it("stays off while the flag is off or the key is not set", async () => {
    const { model } = setup();
    state.on = false;
    expect((await ask(valid)).status).toBe(503);
    state.on = true;
    state.model = null;
    expect((await ask(valid)).status).toBe(503);
    expect(model).not.toHaveBeenCalled();
  });
});

describe("the limit", () => {
  it("answers 429 over the limit and does not call the model", async () => {
    const { model } = setup({ limit: "PT429" });
    const res = await ask(valid);
    expect(res.status).toBe(429);
    expect(model).not.toHaveBeenCalled();
  });

  it("does not call the model when the limit itself fails", async () => {
    const { model } = setup({ limit: "XX000" });
    expect((await ask(valid)).status).toBe(502);
    expect(model).not.toHaveBeenCalled();
  });
});

describe("the answer", () => {
  it("returns the answer, uncached, after counting the question", async () => {
    const { model, rpcs } = setup();
    const res = await ask(valid);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ answer: "Two sites filed." });
    expect(rpcs.indexOf("enforce_rate_limit")).toBeGreaterThan(-1);
    expect(model).toHaveBeenCalledTimes(1);
  });

  it("gives the model the four reads and nothing else", async () => {
    const { model } = setup();
    await ask(valid);
    const req = model.mock.calls[0]?.[0] as Anthropic.MessageCreateParamsNonStreaming;
    expect((req.tools as Anthropic.Tool[]).map((t) => t.name).sort()).toEqual([
      "approved_attendance_days",
      "daily_report_status",
      "material_balances",
      "wage_days"
    ]);
    expect(req.messages).toEqual([{ role: "user", content: valid.question }]);
  });

  it("turns a model failure into a plain message with no detail", async () => {
    setup();
    state.model = async () => {
      throw new Error("401 invalid x-api-key sk-secret");
    };
    const res = await ask(valid);
    expect(res.status).toBe(502);
    expect(JSON.stringify(await res.json())).not.toContain("sk-secret");
  });

  it("stops a model that keeps asking for tools", async () => {
    const { model } = setup({}, Array.from({ length: 10 }, () => tool("daily_report_status", {})));
    const res = await ask(valid);
    expect(res.status).toBe(502);
    expect(model).toHaveBeenCalledTimes(4);
  });

  it("answers a refusal or a cut-off with a plain message", async () => {
    setup({}, [{ content: [], stop_reason: "refusal" }]);
    expect((await ask(valid)).status).toBe(502);
    setup({}, [{ content: [{ type: "text", text: "part" }], stop_reason: "max_tokens" }]);
    expect((await ask(valid)).status).toBe(502);
  });
});

describe("what the model can reach", () => {
  const toolResult = (model: ReturnType<typeof setup>["model"]) => {
    const second = model.mock.calls[1]?.[0] as Anthropic.MessageCreateParamsNonStreaming;
    const last = second.messages.at(-1)?.content as Anthropic.ToolResultBlockParam[];
    return last[0];
  };

  it("sends a bad tool argument back as a tool error and reads nothing", async () => {
    const { model, tables } = setup({}, [
      tool("approved_attendance_days", { from: "2026-11-10", to: "2026-10-01" }),
      text("I could not read that.")
    ]);
    expect((await ask(valid)).status).toBe(200);
    expect(toolResult(model)?.is_error).toBe(true);
    expect(tables).toEqual(["organizations"]);
  });

  it("refuses a tool that does not exist", async () => {
    const { model, tables } = setup({}, [tool("run_sql", { query: "select 1" }), text("No.")]);
    await ask(valid);
    expect(toolResult(model)?.is_error).toBe(true);
    expect(tables).toEqual(["organizations"]);
  });

  it("always reads the owner's organisation, whatever the model puts in the arguments", async () => {
    const { model, eqs, tables } = setup({}, [
      tool("daily_report_status", { org_id: OTHER, org: OTHER, site_id: SITE }),
      text("Nothing found.")
    ]);
    await ask(valid);
    expect(toolResult(model)?.is_error).toBeFalsy();
    expect(tables.filter((t) => t !== "organizations").length).toBeGreaterThan(0);
    const orgFilters = eqs.filter(([col]) => col === "org_id" || col === "id").map(([, v]) => v);
    expect(orgFilters).toContain(ORG);
    expect(orgFilters).not.toContain(OTHER);
  });
});
