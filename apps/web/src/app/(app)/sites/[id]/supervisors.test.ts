import { createElement as h, type ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderStatic } from "@/test-support/render";

vi.mock("../actions", () => ({ assignSupervisor: async () => {}, removeSupervisor: async () => {}, setBackdateLimit: async () => {} }));
const { Supervisors } = await import("./supervisors");

const draw = (over: Partial<ComponentProps<typeof Supervisors>>) =>
  renderStatic(
    h(Supervisors, {
      org: "o1",
      siteId: "s1",
      isOwner: false,
      archived: false,
      members: [{ user_id: "u1", full_name: "Asha Rao", role: "supervisor" }],
      open: [],
      closed: [],
      capped: false,
      lang: "en",
      approval: "approved",
      invited: [],
      ...over
    })
  );

describe("Supervisors", () => {
  it("offers a joined member, with no notice on an approved site", () => {
    const html = draw({});
    expect(html).toContain("Asha Rao");
    expect(html).not.toContain("approves this site");
    expect(html).not.toContain("Not joined yet");
  });

  it("says who has not joined, and why they cannot be picked", () => {
    const html = draw({
      invited: [
        { email: "new@test.local", role: "supervisor", expired: false },
        { email: "late@test.local", role: "accountant", expired: true }
      ]
    });
    expect(html).toContain("new@test.local");
    expect(html).toContain("Invite pending");
    expect(html).toContain("Invite expired");
    expect(html).not.toContain('<option value="new@test.local"');
  });

  it("warns that a pending or rejected site takes no records", () => {
    expect(draw({ approval: "pending" })).toContain("until the owner approves this site");
    expect(draw({ approval: "rejected" })).toContain("rejected this site");
  });

  it("draws no notice and no invites on an archived site", () => {
    const html = draw({ archived: true, approval: "pending", invited: [{ email: "new@test.local", role: "supervisor", expired: false }] });
    expect(html).not.toContain("approves this site");
    expect(html).not.toContain("new@test.local");
  });

  it("speaks Hindi", () => {
    expect(draw({ lang: "hi", approval: "pending" })).toContain("मंज़ूरी");
  });
});
