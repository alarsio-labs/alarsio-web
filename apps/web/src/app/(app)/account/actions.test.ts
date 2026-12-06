import { beforeEach, describe, expect, it, vi } from "vitest";

type Err = { code?: string } | null;
const s: {
  user: { id: string; email?: string } | null;
  signIn: Err;
  updateUser: Err;
  signOutOthers: Err;
  prepare: Err;
  remove: Err;
  del: Err;
  update: { data: { id: string }[] | null; error: Err };
  calls: string[];
  saved?: unknown;
} = { user: null, signIn: null, updateUser: null, signOutOthers: null, prepare: null, remove: null, del: null, update: { data: [], error: null }, calls: [] };

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  }
}));
vi.mock("@/lib/supabase/server", () => ({
  supabaseServer: async () => ({
    auth: {
      getUser: async () => ({ data: { user: s.user } }),
      signInWithPassword: async () => (s.calls.push("signIn"), { error: s.signIn }),
      updateUser: async () => (s.calls.push("updateUser"), { error: s.updateUser }),
      signOut: async ({ scope }: { scope: string }) => (s.calls.push(`signOut:${scope}`), { error: scope === "others" ? s.signOutOthers : null })
    },
    rpc: async (name: string) => (s.calls.push(name), { error: name === "prepare_my_account_deletion" ? s.prepare : s.del }),
    storage: { from: () => ({ remove: async () => (s.calls.push("remove"), { error: s.remove }) }) },
    from: () => ({
      update: (values: unknown) => ({
        eq: () => ({ select: async () => ((s.saved = values), s.update) })
      }),
      insert: async () => ({ error: null })
    })
  })
}));

const { changeMyPassword, deleteMyAccount, updateMyProfile } = await import("./actions");

const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const idle = { status: "idle" } as const;
const err = (message: string) => ({ status: "error", message });

beforeEach(() => {
  Object.assign(s, { user: { id: "u1", email: "a@b.in" }, signIn: null, updateUser: null, signOutOthers: null, prepare: null, remove: null, del: null, calls: [], saved: undefined });
  s.update = { data: [{ id: "u1" }], error: null };
});

describe("updateMyProfile", () => {
  it("refuses a bad phone without saving", async () => {
    expect(await updateMyProfile(idle, fd({ full_name: "Ravi", phone: "abc" }))).toMatchObject({ status: "error" });
    expect(s.saved).toBeUndefined();
  });

  it("saves the cleaned name and phone, and an empty phone clears it", async () => {
    expect(await updateMyProfile(idle, fd({ full_name: " Ravi  Kumar ", phone: " 98765 43210 " }))).toEqual({ status: "saved" });
    expect(s.saved).toEqual({ full_name: "Ravi Kumar", phone: "98765 43210" });
    await updateMyProfile(idle, fd({ full_name: "Ravi", phone: "" }));
    expect(s.saved).toEqual({ full_name: "Ravi", phone: null });
  });

  it("refuses when signed out", async () => {
    s.user = null;
    expect(await updateMyProfile(idle, fd({ full_name: "Ravi", phone: "" }))).toMatchObject({ status: "error" });
  });
});

describe("changeMyPassword", () => {
  const ok = { current_password: "old-password-1", new_password: "a-new-password-9", confirm_password: "a-new-password-9" };

  it("refuses a short or mismatched password before any sign-in", async () => {
    expect(await changeMyPassword(idle, fd({ ...ok, new_password: "short", confirm_password: "short" }))).toMatchObject({ status: "error" });
    expect(await changeMyPassword(idle, fd({ ...ok, confirm_password: "a-different-pass-9" }))).toMatchObject({ status: "error" });
    expect(s.calls).toEqual([]);
  });

  it("does not change anything when the current password is wrong", async () => {
    s.signIn = { code: "invalid_credentials" };
    expect(await changeMyPassword(idle, fd(ok))).toEqual(err("That password is wrong."));
    expect(s.calls).toEqual(["signIn"]);
  });

  it("changes the password, then signs out the other devices", async () => {
    expect(await changeMyPassword(idle, fd(ok))).toEqual({ status: "saved" });
    expect(s.calls).toEqual(["signIn", "updateUser", "signOut:others"]);
  });

  it("says so when the other devices could not be signed out", async () => {
    s.signOutOthers = { code: "x" };
    expect(await changeMyPassword(idle, fd(ok))).toMatchObject({ status: "error", message: expect.stringContaining("other devices") });
  });
});

describe("deleteMyAccount", () => {
  const ok = { password: "my-password-123", confirm: "on" };

  it("needs the tick box and the right password", async () => {
    expect(await deleteMyAccount(idle, fd({ password: "x" }))).toMatchObject({ status: "error" });
    s.signIn = { code: "invalid_credentials" };
    expect(await deleteMyAccount(idle, fd(ok))).toEqual(err("That password is wrong."));
    expect(s.calls).toEqual(["signIn"]);
  });

  it("stops before touching the picture when the person is a sole owner", async () => {
    s.prepare = { code: "PT422" };
    expect(await deleteMyAccount(idle, fd(ok))).toMatchObject({ message: expect.stringContaining("only owner") });
    expect(s.calls).toEqual(["signIn", "prepare_my_account_deletion"]);
  });

  it("does not delete when the picture cannot be removed", async () => {
    s.remove = { code: "x" };
    expect(await deleteMyAccount(idle, fd(ok))).toMatchObject({ status: "error" });
    expect(s.calls).not.toContain("delete_my_account");
  });

  it("maps a rate limit and then a generic failure", async () => {
    s.del = { code: "PT429" };
    expect(await deleteMyAccount(idle, fd(ok))).toMatchObject({ message: expect.stringContaining("Wait an hour") });
    s.del = { code: "XX000" };
    expect(await deleteMyAccount(idle, fd(ok))).toMatchObject({ message: expect.stringContaining("Nothing was removed") });
  });

  it("checks, removes the picture, deletes, then signs out and leaves", async () => {
    await expect(deleteMyAccount(idle, fd(ok))).rejects.toThrow("redirect:/sign-in");
    expect(s.calls).toEqual(["signIn", "prepare_my_account_deletion", "remove", "delete_my_account", "signOut:local"]);
  });
});
