import { describe, expect, it } from "vitest";
import { absentBySite } from "./absent";

const sites = [
  { id: "s2", name: "Worli", status: "active" },
  { id: "s1", name: "Baner", status: "active" },
  { id: "s3", name: "Quiet", status: "active" }
];
const roster = [
  { worker_id: "w1", name: "Ravi" },
  { worker_id: "w2", name: "Anil" },
  // a worker with two assignments appears twice
  { worker_id: "w1", name: "Ravi" }
];

describe("absentBySite", () => {
  it("is empty when nobody is marked absent", () => {
    expect(absentBySite(sites, [], roster, "Worker")).toEqual([]);
  });

  it("lists names per site, sites and names in order, and skips a site with no absent mark", () => {
    const rows = absentBySite(
      sites,
      [
        { site_id: "s2", worker_id: "w1" },
        { site_id: "s1", worker_id: "w1" },
        { site_id: "s1", worker_id: "w2" }
      ],
      roster,
      "Worker"
    );
    expect(rows).toEqual([
      { siteId: "s1", siteName: "Baner", names: ["Anil", "Ravi"] },
      { siteId: "s2", siteName: "Worli", names: ["Ravi"] }
    ]);
  });

  it("counts a worker once even if marked twice, and shows a fallback for a worker not in the roster", () => {
    const rows = absentBySite(
      sites,
      [
        { site_id: "s1", worker_id: "w1" },
        { site_id: "s1", worker_id: "w1" },
        { site_id: "s1", worker_id: "w9" }
      ],
      roster,
      "Worker"
    );
    expect(rows).toEqual([{ siteId: "s1", siteName: "Baner", names: ["Ravi", "Worker"] }]);
  });

  it("drops a mark for a site that is not in the list", () => {
    expect(absentBySite(sites, [{ site_id: "other", worker_id: "w1" }], roster, "Worker")).toEqual([]);
  });
});
