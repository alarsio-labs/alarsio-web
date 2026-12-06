import { describe, expect, it } from "vitest";
import { googleHref, signInPath } from "./google";

describe("signInPath", () => {
  it("adds the error, and next only when it is not the dashboard", () => {
    expect(signInPath("google_failed", "/dashboard")).toBe("/sign-in?error=google_failed");
    expect(signInPath("google_failed", "/reports?org=1")).toBe("/sign-in?error=google_failed&next=%2Freports%3Forg%3D1");
  });
});

describe("googleHref", () => {
  it("keeps next only when it is not the dashboard", () => {
    expect(googleHref("/dashboard")).toBe("/auth/google");
    expect(googleHref("/invite/abc")).toBe("/auth/google?next=%2Finvite%2Fabc");
  });
});
