import { describe, expect, it } from "vitest";

import config from "../next.config";

const rules = async () => (await config.headers?.()) ?? [];
const valueOf = (headers: { key: string; value: string }[], key: string) => headers.find((h) => h.key === key)?.value;

describe("security headers (W-01 to W-05, W-08, W-09)", () => {
  it("sends the plain headers on every route", async () => {
    const all = (await rules()).find((r) => r.source === "/:path*")!.headers;

    expect(valueOf(all, "X-Content-Type-Options")).toBe("nosniff");
    expect(valueOf(all, "X-Frame-Options")).toBe("DENY");
    expect(valueOf(all, "Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(valueOf(all, "Permissions-Policy")).toBe("camera=(), microphone=(), geolocation=()");
    expect(valueOf(all, "Cross-Origin-Opener-Policy")).toBe("same-origin");
  });

  it("only reports with the CSP for now, and forbids framing and plain-http loads", async () => {
    const all = (await rules()).find((r) => r.source === "/:path*")!.headers;
    const csp = valueOf(all, "Content-Security-Policy-Report-Only");

    expect(valueOf(all, "Content-Security-Policy")).toBeUndefined();
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("upgrade-insecure-requests");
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
