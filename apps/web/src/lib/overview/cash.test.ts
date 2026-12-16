import { describe, expect, it } from "vitest";
import { cashWeek, isCashDayRow, weekStart } from "./cash";

const day = (site_id: string, in_paise: number, out_paise: number, advances_paise = 0) => ({ site_id, in_paise, out_paise, advances_paise });
const sites = [
  { id: "s1", name: "Baner", status: "active" },
  { id: "s2", name: "Worli", status: "active" },
  { id: "s3", name: "Quiet", status: "active" }
];

describe("weekStart", () => {
  it("is six days before today, so the window is seven days, across a month and a year", () => {
    expect(weekStart("2026-12-13")).toBe("2026-12-07");
    expect(weekStart("2026-03-03")).toBe("2026-02-25");
    expect(weekStart("2027-01-02")).toBe("2026-12-27");
  });
});

describe("isCashDayRow", () => {
  it("needs a site and whole-paise numbers", () => {
    expect(isCashDayRow(day("s1", 0, 100))).toBe(true);
    expect(isCashDayRow({ ...day("s1", 0, 100), advances_paise: "5" })).toBe(false);
    expect(isCashDayRow({ ...day("s1", 0, 100), out_paise: 1.5 })).toBe(false);
    expect(isCashDayRow({ in_paise: 0, out_paise: 0, advances_paise: 0 })).toBe(false);
    expect(isCashDayRow(null)).toBe(false);
  });
});

describe("cashWeek", () => {
  it("is zero and empty with no rows", () => {
    expect(cashWeek(sites, [])).toEqual({ receivedPaise: 0, spentPaise: 0, sites: [] });
  });

  it("sums days per site, counts advances as spent, and orders by spent then name", () => {
    const w = cashWeek(sites, [day("s1", 500000, 10000, 2000), day("s1", 0, 3000), day("s2", 0, 90000)]);
    expect(w.sites).toEqual([
      { siteId: "s2", siteName: "Worli", receivedPaise: 0, spentPaise: 90000 },
      { siteId: "s1", siteName: "Baner", receivedPaise: 500000, spentPaise: 15000 }
    ]);
    expect(w.receivedPaise).toBe(500000);
    expect(w.spentPaise).toBe(105000);
  });

  it("nets a reversal that made a day negative, and drops a site not in the list", () => {
    const w = cashWeek(sites, [day("s1", 0, -500), day("other", 0, 99999)]);
    expect(w.sites.map((s) => s.siteId)).toEqual(["s1"]);
    expect(w.spentPaise).toBe(-500);
  });
});
