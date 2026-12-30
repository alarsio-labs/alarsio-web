import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "./route";

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "k");
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://www.alarsio.com");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const answer = (result: () => Promise<Response>) => {
  const fetch = vi.fn(result);
  vi.stubGlobal("fetch", fetch);
  return fetch;
};

describe("GET /api/health", () => {
  it.each([
    ["rows are readable", () => Response.json([])],
    ["Postgres refuses the read", () => Response.json({ code: "42501" }, { status: 401 })]
  ])("is healthy when %s", async (_, response) => {
    const fetch = answer(async () => response());
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, ms: expect.any(Number) });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(fetch).toHaveBeenCalledWith("https://x.supabase.co/rest/v1/organizations?select=id&limit=0", expect.objectContaining({ headers: { apikey: "k" } }));
  });

  it.each([
    ["the database is down", async () => Response.json({ code: "PGRST001" }, { status: 503 })],
    ["the key is wrong", async () => Response.json({ message: "Invalid API key" }, { status: 401 })],
    ["the reply is not JSON", async () => new Response("bad gateway", { status: 502 })],
    ["the request times out", async () => Promise.reject(new DOMException("slow", "TimeoutError"))]
  ])("is 503 with no detail when %s", async (_, result) => {
    answer(result);
    const res = await GET();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false });
  });
});
