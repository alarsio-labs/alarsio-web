import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// Google sends the person back here. The Supabase client is a fake that records the code swap.
const sb = vi.hoisted(() => ({
  codes: [] as string[],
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
    auth: { exchangeCodeForSession: async (code: string) => (sb.codes.push(code), sb.result) }
  })
}));

const { GET } = await import("./route");

const open = async (query: string) => {
  const res = await GET(new NextRequest(`https://app.test/auth/callback?${query}`));
  return (res.headers.get("location") ?? "").replace("https://app.test", "");
};

beforeEach(() => {
  sb.codes.length = 0;
  sb.profiles.length = 0;
  sb.result = { data: { user: { id: "u1" } }, error: null };
});

describe("the Google callback", () => {
  it("swaps the code, makes the profile and opens the page asked for", async () => {
    expect(await open("code=abc&next=/reports")).toBe("/reports");
    expect(sb.codes).toEqual(["abc"]);
    expect(sb.profiles).toEqual(["u1"]);
  });

  it("opens the dashboard when next is missing or points off the site", async () => {
    expect(await open("code=abc")).toBe("/dashboard");
    expect(await open("code=abc&next=//evil.example")).toBe("/dashboard");
  });

  it("sends a cancelled sign-in back, keeping the invite", async () => {
    const invite = `/invite/${"a".repeat(64)}`;
    expect(await open(`error=access_denied&next=${encodeURIComponent(invite)}`)).toBe(`/sign-in?error=google_cancelled&next=${encodeURIComponent(invite)}`);
    expect(sb.codes).toEqual([]);
  });

  it("sends any other provider error, a missing code and a refused code to sign-in", async () => {
    expect(await open("error=server_error")).toBe("/sign-in?error=google_failed");
    expect(await open("next=/reports")).toBe("/sign-in?error=google_failed&next=%2Freports");
    sb.result = { data: { user: null }, error: { code: "bad_code_verifier" } };
    expect(await open("code=abc")).toBe("/sign-in?error=google_failed");
    expect(sb.profiles).toEqual([]);
  });
});
