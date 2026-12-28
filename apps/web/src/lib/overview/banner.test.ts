import { describe, expect, it } from "vitest";
import { banner } from "./banner";

describe("banner", () => {
  it("lists only what is above zero, each linked to its page", () => {
    expect(banner({ dpr: 2, payments: 0, edits: 1, lowStock: 3 }, "o1")).toEqual({
      alerts: [
        { key: "dpr", n: 2, href: "/reports?org=o1" },
        { key: "edits", n: 1, href: "/edits?org=o1" },
        { key: "lowStock", n: 3, href: "/materials?org=o1" }
      ],
      unsure: false
    });
  });

  it("is all clear when every count is zero, and leaves out what the role does not act on", () => {
    expect(banner({ dpr: 0, lowStock: 0 }, "o1")).toEqual({ alerts: [], unsure: false });
  });

  it("is never all clear when a count could not be read", () => {
    expect(banner({ dpr: null, payments: 0 }, "o1")).toEqual({ alerts: [], unsure: true });
  });
});
