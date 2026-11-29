import { afterEach, describe, expect, it, vi } from "vitest";

import config from "../next.config";

const rules = async () => (await config.headers?.()) ?? [];
const valueOf = (headers: { key: string; value: string }[], key: string) => headers.find((h) => h.key === key)?.value;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

// NODE_ENV is read when the config loads, so load a fresh copy for each value.
async function cspHeaders(env: string) {
  vi.stubEnv("NODE_ENV", env);
  vi.resetModules();
  const fresh = (await import("../next.config")).default;
  return (await fresh.headers!()).find((r) => r.source === "/:path*")!.headers;
}

describe("security headers (W-01 to W-05, W-08, W-09)", () => {
  it("sends the plain headers on every route", async () => {
    const all = (await rules()).find((r) => r.source === "/:path*")!.headers;

    expect(valueOf(all, "X-Content-Type-Options")).toBe("nosniff");
    expect(valueOf(all, "X-Frame-Options")).toBe("DENY");
    expect(valueOf(all, "Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(valueOf(all, "Permissions-Policy")).toBe("camera=(), microphone=(), geolocation=()");
    expect(valueOf(all, "Cross-Origin-Opener-Policy")).toBe("same-origin");
  });

  it("enforces the CSP in production, and forbids framing and plain-http loads", async () => {
    const csp = await cspHeaders("production");

    expect(valueOf(csp, "Content-Security-Policy-Report-Only")).toBeUndefined();
    expect(valueOf(csp, "Content-Security-Policy")).toContain("frame-ancestors 'none'");
    expect(valueOf(csp, "Content-Security-Policy")).toContain("upgrade-insecure-requests");
  });

  it("lets images load from the Supabase project, for report photos, and nothing else", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://abc.supabase.co");
    const csp = valueOf(await cspHeaders("production"), "Content-Security-Policy")!;

    expect(csp).toContain("img-src 'self' data: blob: https://abc.supabase.co;");
    expect(csp).toContain("connect-src 'self';");
  });

  it("only reports with the CSP outside production, so next dev keeps working", async () => {
    const csp = await cspHeaders("development");

    expect(valueOf(csp, "Content-Security-Policy")).toBeUndefined();
    expect(valueOf(csp, "Content-Security-Policy-Report-Only")).toContain("default-src 'self'");
  });

  it("still keeps signed-in and sign-in pages out of search results", async () => {
    const sign = (await rules()).find((r) => r.source === "/sign-in/:path*")!.headers;
    expect(valueOf(sign, "X-Robots-Tag")).toBe("noindex, nofollow");
  });
});

describe("video caching (W-25)", () => {
  it("lets browsers keep the video and poster for a day", async () => {
    const video = (await rules()).find((r) => r.source === "/video/:path*")!.headers;
    expect(valueOf(video, "Cache-Control")).toBe("public, max-age=86400, stale-while-revalidate=604800");
  });
});
