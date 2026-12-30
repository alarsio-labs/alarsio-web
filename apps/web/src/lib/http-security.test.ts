import { afterEach, describe, expect, it, vi } from "vitest";
import { authCookieOptions, configuredOrigin, contentSecurityPolicy } from "./http-security";

afterEach(() => vi.unstubAllEnvs());

describe("crash reporter in the CSP", () => {
  it("allows only the DSN's ingest host in connect-src", () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://key@o1.ingest.de.sentry.io/42");
    expect(contentSecurityPolicy()).toContain("connect-src 'self' https://o1.ingest.de.sentry.io;");
  });

  it("adds nothing when the DSN is unset, mistyped or not https", () => {
    for (const dsn of ["", "not a url", "http://key@host.test/1"]) {
      vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", dsn);
      expect(contentSecurityPolicy()).toContain("connect-src 'self';");
    }
  });
});

describe("Google Analytics in the CSP", () => {
  it("allows Google only on the public pages, and only with a measurement ID", () => {
    vi.stubEnv("NEXT_PUBLIC_GA_ID", "G-ABC1234567");
    expect(contentSecurityPolicy()).toContain("script-src 'self' 'unsafe-inline' https://www.googletagmanager.com;");
    expect(contentSecurityPolicy()).toContain("https://*.google-analytics.com");
    expect(contentSecurityPolicy("nonce")).not.toContain("google");
    vi.stubEnv("NEXT_PUBLIC_GA_ID", "");
    expect(contentSecurityPolicy()).not.toContain("google");
  });
});

describe("production transport and sessions", () => {
  it("requires HTTPS and sets server-only auth cookie flags", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(configuredOrigin("https://example.test/")?.origin).toBe("https://example.test");
    for (const url of ["http://example.test", "http://localhost:54321", "https://fixture@example.test"]) {
      expect(() => configuredOrigin(url)).toThrow();
    }
    expect(authCookieOptions()).toEqual({ httpOnly: true, secure: true, sameSite: "lax" });
  });

  it("limits development HTTP to loopback", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(configuredOrigin("http://127.0.0.1:54321")?.origin).toBe("http://127.0.0.1:54321");
    expect(() => configuredOrigin("http://example.test")).toThrow();
    expect(authCookieOptions()).toEqual({ httpOnly: true, secure: false, sameSite: "lax" });
  });
});
