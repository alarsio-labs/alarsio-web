import { beforeEach, describe, expect, it, vi } from "vitest";

const write = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  }
}));
// Every filter returns the same builder; select() ends the chain.
const builder = (op: string, row: unknown) => {
  const b = { eq: () => b, in: (_: string, ids: string[]) => (write("ids", ids), b), select: () => write(op, row) };
  return b;
};
vi.mock("@/lib/supabase/server", () => ({
  supabaseServer: async () => ({
    from: () => ({
      insert: (row: unknown) => builder("insert", row),
      update: (row: unknown) => builder("update", row)
    })
  })
}));

const { moveToContractor, saveContractor } = await import("./contractor-actions");

const ORG = "aaaaaaaa-0000-4000-8000-000000000001";
const GANG = "cccccccc-0000-4000-8000-000000000001";
const WORKER = "77000000-0000-4000-8000-000000000001";

const form = (fields: [string, string][]) => {
  const f = new FormData();
  f.set("org_id", ORG);
  for (const [k, v] of fields) f.append(k, v);
  return f;
};
const ok = { data: [{ id: GANG }], error: null };

beforeEach(() => {
  write.mockReset();
  write.mockResolvedValue(ok);
});

describe("saveContractor", () => {
  it("adds a contractor with a trimmed name and no phone", async () => {
    await expect(saveContractor(form([["name", " Raju "], ["phone", ""]]))).rejects.toThrow("done=contractor_saved");
    expect(write).toHaveBeenCalledWith("insert", { org_id: ORG, name: "Raju", phone: null });
  });

  it("renames when the form carries an id", async () => {
    await expect(saveContractor(form([["id", GANG], ["name", "Raju"]]))).rejects.toThrow("done=contractor_saved");
    expect(write).toHaveBeenCalledWith("update", { name: "Raju", phone: null });
  });

  it("says when the name is taken", async () => {
    write.mockResolvedValue({ data: null, error: { code: "23505" } });
    await expect(saveContractor(form([["name", "Raju"]]))).rejects.toThrow("error=contractor_exists");
  });

  it("refuses an empty name without calling the database", async () => {
    await expect(saveContractor(form([["name", "  "]]))).rejects.toThrow("error=contractor_invalid");
    expect(write).not.toHaveBeenCalled();
  });
});

describe("moveToContractor", () => {
  it("moves the ticked workers", async () => {
    await expect(moveToContractor(form([["contractor_id", GANG], ["worker_id", WORKER], ["worker_id", "junk"]]))).rejects.toThrow(
      "done=contractor_set"
    );
    expect(write).toHaveBeenCalledWith("ids", [WORKER]);
    expect(write).toHaveBeenCalledWith("update", { contractor_id: GANG });
  });

  it("takes workers out of a gang when none is picked", async () => {
    await expect(moveToContractor(form([["contractor_id", ""], ["worker_id", WORKER]]))).rejects.toThrow("done=contractor_set");
    expect(write).toHaveBeenCalledWith("update", { contractor_id: null });
  });

  it("asks for at least one worker", async () => {
    await expect(moveToContractor(form([["contractor_id", GANG]]))).rejects.toThrow("error=contractor_no_workers");
    expect(write).not.toHaveBeenCalled();
  });

  it("treats an update that touched nothing as not permitted", async () => {
    write.mockResolvedValue({ data: [], error: null });
    await expect(moveToContractor(form([["contractor_id", GANG], ["worker_id", WORKER]]))).rejects.toThrow("error=not_permitted");
  });
});
