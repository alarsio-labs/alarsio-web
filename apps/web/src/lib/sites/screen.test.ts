import { describe, expect, it } from "vitest";
import { approvalTag, siteTag } from "./screen";

describe("siteTag", () => {
  it("shows running and finished sites in ink", () => {
    expect(siteTag("active")).toEqual({ word: "Active", tone: "ink" });
    expect(siteTag("completed")).toEqual({ word: "Completed", tone: "ink" });
  });

  it("mutes sites that are not running, and never marks a site red-deep", () => {
    for (const s of ["planned", "paused", "archived"] as const) expect(siteTag(s).tone).toBe("muted");
  });
});

describe("approvalTag", () => {
  it("asks for action on a site waiting for the owner, and marks a rejected one", () => {
    expect(approvalTag("pending")).toEqual({ word: "Needs approval", tone: "action" });
    expect(approvalTag("rejected")).toEqual({ word: "Rejected", tone: "attention" });
    expect(approvalTag("approved").tone).toBe("ink");
  });
});
