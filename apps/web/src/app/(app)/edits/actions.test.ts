import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  inserts: [] as { table: string; row: Record<string, unknown> }[],
  result: { error: null } as { error: { code?: string } | null }
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  }
}));
// Only insert exists: an update or delete of anything would throw.
vi.mock("@/lib/supabase/server", () => ({
  supabaseServer: async () => ({
    from: (table: string) => ({
      insert: async (row: Record<string, unknown>) => {
        db.inserts.push({ table, row });
        return db.result;
      }
    })
  })
}));

const { markChecked } = await import("./actions");

const ORG = "aaaaaaaa-0000-4000-8000-000000000001";

const run = (fields: Record<string, string>) => {
  const form = new FormData();
  for (const [k, v] of Object.entries({ org_id: ORG, audit_id: "42", show: "pending", page: "1", ...fields })) form.set(k, v);
  return markChecked(form);
};

beforeEach(() => {
  db.inserts.length = 0;
  db.result = { error: null };
});

describe("markChecked", () => {
  it("adds only a review record, and goes back to the same list", async () => {
    await expect(run({ show: "all", page: "2" })).rejects.toThrow(`REDIRECT /edits?org=${ORG}&show=all&page=2&saved=1`);
    expect(db.inserts).toEqual([{ table: "edit_reviews", row: { org_id: ORG, audit_id: 42 } }]);
  });

  it("treats an already checked edit as done", async () => {
    db.result = { error: { code: "23505" } };
    await expect(run({})).rejects.toThrow(/page=1&saved=1$/);
  });

  it("says so when the database refuses", async () => {
    db.result = { error: { code: "42501" } };
    await expect(run({})).rejects.toThrow("&error=check");
  });

  it("writes nothing for a bad organisation or event id", async () => {
    const bad: Record<string, string>[] = [{ org_id: "x" }, { audit_id: "abc" }, { audit_id: "0" }];
    for (const fields of bad) await expect(run(fields)).rejects.toThrow("REDIRECT /dashboard");
    expect(db.inserts).toEqual([]);
  });
});
