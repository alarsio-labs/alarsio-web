import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const sb = vi.hoisted(() => ({
  args: [] as unknown[],
  result: { data: { url: "https://accounts.google.com/o/oauth2/v2/auth?x=1" as string | null }, error: null as { code: string } | null },
  remembered: [] as string[]
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({ publicEnv: () => ({ siteUrl: "https://app.test" }) }));
vi.mock("@/lib/auth/pending-invite", () => ({
  rememberInvite: async (next: string) => {
    sb.remembered.push(next);
  }
}));
vi.mock("@/lib/supabase/server", () => ({
  supabaseServer: async () => ({
    auth: { signInWithOAuth: async (args: unknown) => (sb.args.push(args), sb.result) }
  })
}));

const { GET } = await import("./route");

const open = async (query = "") => {
  const res = await GET(new NextRequest(`https://app.test/auth/google${query}`));
  return (res.headers.get("location") ?? "").replace("https://app.test", "");
};

beforeEach(() => {
  sb.args.length = 0;
  sb.remembered.length = 0;
  sb.result = { data: { url: "https://accounts.google.com/o/oauth2/v2/auth?x=1" }, error: null };
});

describe("Continue with Google", () => {
  it("starts the sign-in and sends the person to Google", async () => {
    expect(await open()).toBe("https://accounts.google.com/o/oauth2/v2/auth?x=1");
    expect(sb.args).toEqual([
      { provider: "google", options: { redirectTo: "https://app.test/auth/callback?next=%2Fdashboard", queryParams: { prompt: "select_account" } } }
    ]);
  });

  it("carries a safe next page through the callback, and drops an unsafe one", async () => {
    await open("?next=/reports");
    await open("?next=https://evil.example");
    const to = (i: number) => (sb.args[i] as { options: { redirectTo: string } }).options.redirectTo;
    expect(to(0)).toBe("https://app.test/auth/callback?next=%2Freports");
    expect(to(1)).toBe("https://app.test/auth/callback?next=%2Fdashboard");
  });

  it("remembers an invite before leaving the site", async () => {
    const invite = `/invite/${"b".repeat(64)}`;
    await open(`?next=${encodeURIComponent(invite)}`);
    expect(sb.remembered).toEqual([invite]);
  });

  it("goes back to sign-in when the sign-in cannot start", async () => {
    sb.result = { data: { url: null }, error: { code: "x" } };
    expect(await open()).toBe("/sign-in?error=google_failed");
  });
});
