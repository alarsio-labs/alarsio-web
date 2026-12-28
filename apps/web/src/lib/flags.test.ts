import { describe, expect, it, vi } from "vitest";
import { isOn, parseFlags } from "./flags";

const none = { AI_ASK: undefined };

describe("parseFlags", () => {
  it("turns every flag off when nothing is set", () => {
    expect(parseFlags(none)).toEqual({ AI_ASK: false });
  });

  it("turns a flag on only for 1 or true", () => {
    expect(parseFlags({ AI_ASK: " TRUE " })).toEqual({ AI_ASK: true });
    expect(parseFlags({ AI_ASK: "yes" })).toEqual({ AI_ASK: false });
  });

  it("keeps empty and 0 off", () => {
    expect(parseFlags({ AI_ASK: "" })).toEqual({ AI_ASK: false });
    expect(parseFlags({ AI_ASK: "0" })).toEqual({ AI_ASK: false });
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
