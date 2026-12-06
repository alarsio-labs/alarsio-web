import { describe, expect, it, vi } from "vitest";
import { isOn, parseFlags } from "./flags";

const none = { SITE_APPROVAL: undefined, MATERIAL_REQUESTS: undefined, AI_ASK: undefined };

describe("parseFlags", () => {
  it("turns every flag off when nothing is set", () => {
    expect(parseFlags(none)).toEqual({ SITE_APPROVAL: false, MATERIAL_REQUESTS: false, AI_ASK: false });
  });

  it("turns a flag on only for 1 or true", () => {
    const f = parseFlags({ SITE_APPROVAL: "1", MATERIAL_REQUESTS: " TRUE ", AI_ASK: "yes" });
    expect(f).toEqual({ SITE_APPROVAL: true, MATERIAL_REQUESTS: true, AI_ASK: false });
  });

  it("keeps empty and 0 off", () => {
    expect(parseFlags({ ...none, SITE_APPROVAL: "", AI_ASK: "0" })).toEqual({ SITE_APPROVAL: false, MATERIAL_REQUESTS: false, AI_ASK: false });
  });
});

describe("isOn", () => {
  it("is off by default in the test environment", () => {
    expect(isOn("AI_ASK")).toBe(false);
  });

  it("keeps outbound AI off even when an old deployment flag is set", async () => {
    vi.stubEnv("NEXT_PUBLIC_FLAG_AI_ASK", "1");
    vi.resetModules();
    try {
      expect((await import("./flags")).isOn("AI_ASK")).toBe(false);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
