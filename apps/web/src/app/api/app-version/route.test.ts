import { afterEach, describe, expect, it, vi } from "vitest";

import { PILOT_APK } from "@/lib/site/download";
import { GET } from "./route";

afterEach(() => vi.unstubAllEnvs());

describe("GET /api/app-version", () => {
  it("gives the pilot version and nothing else", async () => {
    const res = GET();
    expect(await res.json()).toEqual({ version: PILOT_APK.version });
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=3600");
  });

  it("gives no version when the download points somewhere else", async () => {
    vi.stubEnv("NEXT_PUBLIC_APK_URL", "https://example.com/other.apk");
    expect(await GET().json()).toEqual({ version: null });
  });

  it("ignores a setting that is not an https link", async () => {
    vi.stubEnv("NEXT_PUBLIC_APK_URL", "http://example.com/other.apk");
    expect(await GET().json()).toEqual({ version: PILOT_APK.version });
  });
});
