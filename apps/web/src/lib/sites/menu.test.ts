import { describe, expect, it } from "vitest";
import { toMenuSites } from "./menu";

const row = { id: "0fe85e14-1111-4222-8333-444455556666", org_id: "org-1", name: "Rohini", status: "active", approval_status: "approved" };

describe("toMenuSites", () => {
  it("keeps what the switcher needs", () => {
    expect(toMenuSites([row])).toEqual([{ id: row.id, orgId: "org-1", name: "Rohini", archived: false, approved: true }]);
  });

  it("marks an archived site, and one that is still waiting for approval", () => {
    expect(toMenuSites([{ ...row, status: "archived" }])[0]?.archived).toBe(true);
    for (const approval_status of ["pending", "rejected", undefined]) expect(toMenuSites([{ ...row, approval_status }])[0]?.approved).toBe(false);
  });

  it("skips a malformed row, and is empty when the read failed", () => {
    expect(toMenuSites([null, {}, { ...row, id: "x" }, { ...row, name: null }])).toEqual([]);
    expect(toMenuSites(null)).toEqual([]);
  });
});
