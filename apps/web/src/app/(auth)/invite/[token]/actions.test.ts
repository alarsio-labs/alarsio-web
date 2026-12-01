import { beforeEach, describe, expect, it, vi } from "vitest";

// Accepting an invite (#141). accept_invite returns null for an unknown, expired,
// revoked or used token: one answer for all (ADR-019, I5).

const db = vi.hoisted(() => ({
  calls: [] as { fn: string; args: Record<string, unknown> }[],
  result: { data: "membership-id" as unknown, error: null as { code?: string } | null }
}));

// The invite remembered at sign-up must be forgotten once it is used or refused,
// or the dashboard would keep sending the person back to it.
const jar = vi.hoisted(() => ({ deleted: [] as string[] }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => undefined,
    set: () => undefined,
    delete: (name: string) => {
      jar.deleted.push(name);
    }
  })
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  }
}));
// Only rpc and auth.signOut exist on this client, so the test also proves the actions write no table.
const auth = vi.hoisted(() => ({ signOuts: 0 }));
vi.mock("@/lib/supabase/server", () => ({
  supabaseServer: async () => ({
    rpc: async (fn: string, args: Record<string, unknown>) => {
      db.calls.push({ fn, args });
      return db.result;
    },
    auth: {
      signOut: async () => {
        auth.signOuts += 1;
        return { error: null };
      }
    }
  })
}));

const { acceptInvite, signOutForInvite } = await import("./actions");

const TOKEN = "a".repeat(64);
const form = (token: string) => {
  const f = new FormData();
  f.set("token", token);
  return f;
};

async function target(run: () => Promise<unknown>): Promise<string> {
  try {
    await run();
  } catch (error) {
    const m = /^REDIRECT (.*)$/.exec(error instanceof Error ? error.message : "");
    if (m?.[1]) return m[1];
    throw error;
  }
  throw new Error("the action did not redirect");
}

beforeEach(() => {
  db.calls.length = 0;
  db.result = { data: "membership-id", error: null };
  jar.deleted.length = 0;
  auth.signOuts = 0;
});

describe("the remembered invite", () => {
  it("is forgotten when the invite is accepted", async () => {
    expect(await target(() => acceptInvite(form(TOKEN)))).toBe("/dashboard");
    expect(jar.deleted).toEqual(["alarsio_invite"]);
  });

  it("is forgotten when the invite is refused, so the dashboard cannot loop back to it", async () => {
    db.result = { data: null, error: null };
    expect(await target(() => acceptInvite(form(TOKEN)))).toBe("/invite/invalid");
    expect(jar.deleted).toEqual(["alarsio_invite"]);
  });
});

describe("acceptInvite", () => {
  it("refuses a malformed token without calling the database", async () => {
    for (const token of ["", "short", "A".repeat(64), `${"a".repeat(63)}g`, "a".repeat(65)]) {
      expect(await target(() => acceptInvite(form(token)))).toBe("/invite/invalid");
    }
    expect(db.calls).toHaveLength(0);
  });

  it("refuses an unknown, expired, revoked or used token with one answer", async () => {
    db.result = { data: null, error: null };
    expect(await target(() => acceptInvite(form(TOKEN)))).toBe("/invite/invalid");
  });

  it("refuses when the database refuses", async () => {
    db.result = { data: null, error: { code: "42501" } };
    expect(await target(() => acceptInvite(form(TOKEN)))).toBe("/invite/invalid");
  });

  it("says so when there were too many attempts", async () => {
    db.result = { data: null, error: { code: "PT429" } };
    expect(await target(() => acceptInvite(form(TOKEN)))).toBe("/invite/invalid?reason=rate");
  });

  it("says so when the invite would lower the only owner, and still forgets it", async () => {
    db.result = { data: null, error: { code: "PT422" } };
    expect(await target(() => acceptInvite(form(TOKEN)))).toBe("/invite/invalid?reason=owner");
    expect(jar.deleted).toEqual(["alarsio_invite"]);
  });

  it("accepts a valid token and goes to the dashboard", async () => {
    expect(await target(() => acceptInvite(form(TOKEN)))).toBe("/dashboard");
    expect(db.calls).toEqual([{ fn: "accept_invite", args: { p_token: TOKEN } }]);
  });

  // ADR-065: only the invited email can accept. The database says PT403 and leaves the invite unused.
  it("says the invite is for another email, and forgets it", async () => {
    db.result = { data: null, error: { code: "PT403" } };
    expect(await target(() => acceptInvite(form(TOKEN)))).toBe("/invite/invalid?reason=email");
    expect(jar.deleted).toEqual(["alarsio_invite"]);
  });

  it("does not treat a refusal for another email as a success", async () => {
    db.result = { data: "membership-id", error: { code: "PT403" } };
    expect(await target(() => acceptInvite(form(TOKEN)))).toBe("/invite/invalid?reason=email");
  });
});

describe("signOutForInvite (\"Not you?\")", () => {
  it("signs out and returns to the same invite after sign-in", async () => {
    expect(await target(() => signOutForInvite(form(TOKEN)))).toBe(`/sign-in?next=${encodeURIComponent(`/invite/${TOKEN}`)}`);
    expect(auth.signOuts).toBe(1);
  });

  it("signs out but puts nothing odd in the redirect when the token is malformed", async () => {
    for (const token of ["", "short", "../../evil", `${"a".repeat(63)}g`, "a".repeat(65)]) {
      auth.signOuts = 0;
      expect(await target(() => signOutForInvite(form(token)))).toBe("/sign-in");
      expect(auth.signOuts).toBe(1);
    }
  });

  it("does not forget the remembered invite, so signing up with the right address still lands on it", async () => {
    await target(() => signOutForInvite(form(TOKEN)));
    expect(jar.deleted).toEqual([]);
    expect(db.calls).toHaveLength(0);
  });
});
