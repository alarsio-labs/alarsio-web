import { createElement as h } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderStatic } from "@/test-support/render";
import type { SiteRecord } from "@/lib/sites/rows";

vi.mock("../actions", () => ({ reviewSite: async () => {} }));
const { Approval } = await import("./approval");

const site: SiteRecord = {
  id: "51000000-0000-4000-8000-000000000001",
  name: "Tower A",
  address: "12 MG Road",
  status: "planned",
  latitude: 18.5,
  longitude: 73.8,
  geofence_radius_m: 200,
  archived_at: null,
  approval_status: "pending",
  rejection_reason: null
};
const draw = (over: Partial<SiteRecord>, canReview: boolean) => renderStatic(h(Approval, { org: "o1", site: { ...site, ...over }, canReview }));

describe("Approval", () => {
  it("draws nothing for an approved site", () => {
    expect(draw({ approval_status: "approved" }, true)).toBe("");
  });

  it("tells everyone a pending site waits, and gives only the owner the buttons", () => {
    expect(draw({}, false)).toContain("waiting for the owner");
    expect(draw({}, false)).not.toContain("<form");
    const owner = draw({}, true);
    expect(owner).toContain("Approve this site");
    expect(owner).toContain("Reject this site");
    expect(owner).toContain('value="approved"');
    expect(owner).toContain('value="rejected"');
  });

  it("asks for a reason before a rejection", () => {
    expect(draw({}, true)).toMatch(/<textarea[^>]*name="reason"[^>]*required|<textarea[^>]*required[^>]*name="reason"/);
  });

  it("shows why a site was rejected, and lets the owner change their mind but not reject twice", () => {
    const owner = draw({ approval_status: "rejected", rejection_reason: "Wrong plot" }, true);
    expect(owner).toContain("Wrong plot");
    expect(owner).toContain("Approve this site");
    expect(owner).not.toContain("Reject this site");
  });

  it("offers no decision on an archived site", () => {
    expect(draw({ status: "archived" }, true)).not.toContain("<form");
  });
});
