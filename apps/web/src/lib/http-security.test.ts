import { afterEach, describe, expect, it, vi } from "vitest";
import { authCookieOptions, configuredOrigin } from "./http-security";

afterEach(() => vi.unstubAllEnvs());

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
