import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  rpcs: [] as { fn: string; args: unknown }[],
  error: null as { code?: string } | null,
  revalidated: [] as unknown[][]
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: (...args: unknown[]) => db.revalidated.push(args) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  }
}));
vi.mock("@/lib/supabase/server", () => ({
  supabaseServer: async () => ({
    rpc: async (fn: string, args: unknown) => {
      db.rpcs.push({ fn, args });
      return { error: db.error };
    }
  })
}));

const { setModuleEnabled } = await import("./actions");

const ORG = "aaaaaaaa-0000-4000-8000-000000000001";
const form = (over: Record<string, string> = {}) => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ org_id: ORG, module: "material_requests", enabled: "true", ...over })) f.set(k, v);
  return f;
};

beforeEach(() => {
  db.rpcs.length = 0;
  db.revalidated.length = 0;
  db.error = null;
});

describe("setModuleEnabled", () => {
  it("switches an add-on on and off, and refreshes every page", async () => {
    await expect(setModuleEnabled(form())).rejects.toThrow(`REDIRECT /settings?org=${ORG}&saved=1`);
    await expect(setModuleEnabled(form({ enabled: "false" }))).rejects.toThrow(`REDIRECT /settings?org=${ORG}&saved=1`);
    expect(db.rpcs).toEqual([
      { fn: "set_module_enabled", args: { p_org_id: ORG, p_module: "material_requests", p_enabled: true } },
      { fn: "set_module_enabled", args: { p_org_id: ORG, p_module: "material_requests", p_enabled: false } }
    ]);
    expect(db.revalidated).toEqual([["/", "layout"], ["/", "layout"]]);
  });

  it("asks the database nothing for a core module, a bad organisation or a bad setting", async () => {
    const wrong: Record<string, string>[] = [{ module: "attendance" }, { module: "" }, { org_id: "x" }, { enabled: "yes" }];
    for (const bad of wrong) await setModuleEnabled(form(bad));
    expect(db.rpcs).toEqual([]);
  });

  it("says so when the database refuses", async () => {
    db.error = { code: "42501" };
    await expect(setModuleEnabled(form())).rejects.toThrow(`REDIRECT /settings?org=${ORG}&error=module_failed`);
  });
});
