import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// The email link lands here (reset, sign-up, invite). The Supabase client is a fake
// that records verifyOtp calls and returns what the test sets.
const sb = vi.hoisted(() => ({
  verify: [] as unknown[],
  result: { data: { user: { id: "u1" } as { id: string } | null }, error: null as { code: string } | null },
  profiles: [] as string[]
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/profile", () => ({
  ensureProfile: async (_s: unknown, user: { id: string }) => {
    sb.profiles.push(user.id);
  }
}));
vi.mock("@/lib/supabase/server", () => ({
  supabaseServer: async () => ({
    auth: { verifyOtp: async (args: unknown) => (sb.verify.push(args), sb.result) }
  })
}));

const { GET } = await import("./route");

const open = async (query: string) => {
  const res = await GET(new NextRequest(`https://app.test/auth/confirm?${query}`));
  const location = res.headers.get("location") ?? "";
  return location.replace("https://app.test", "");
};

beforeEach(() => {
  sb.verify.length = 0;
  sb.profiles.length = 0;
  sb.result = { data: { user: { id: "u1" } }, error: null };
});

describe("a password reset link (type=recovery)", () => {
  it("signs the person in and opens the new-password page", async () => {
    expect(await open("token_hash=abc&type=recovery&next=/update-password")).toBe("/update-password");
    expect(sb.verify).toEqual([{ token_hash: "abc", type: "recovery" }]);
    expect(sb.profiles).toEqual(["u1"]);
  });

  it("sends an expired or used token to the reset-again page", async () => {
    sb.result = { data: { user: null }, error: { code: "otp_expired" } };
    expect(await open("token_hash=abc&type=recovery&next=/update-password")).toBe("/link-expired?for=reset");
    expect(sb.profiles).toEqual([]);
  });

  it("sends a link with no token_hash (the default Supabase template's ?code=) to the reset-again page", async () => {
    expect(await open("code=pkce&type=recovery&next=/update-password")).toBe("/link-expired?for=reset");
    expect(sb.verify).toEqual([]);
  });

  it("ignores a next that leaves the site", async () => {
    expect(await open("token_hash=abc&type=recovery&next=//evil.test")).toBe("/dashboard");
  });
});

describe("other link types", () => {
  it("rejects a type that is not an email link type, without calling Supabase", async () => {
    expect(await open("token_hash=abc&type=bogus&next=/dashboard")).toBe("/link-expired");
    expect(sb.verify).toEqual([]);
  });

  it("confirms a sign-up link and opens next", async () => {
    expect(await open("token_hash=abc&type=email&next=/dashboard")).toBe("/dashboard");
  });
});
