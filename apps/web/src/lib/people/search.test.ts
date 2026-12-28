import { describe, expect, it } from "vitest";
import { searchTerm } from "@/lib/app/search";
import { matching, searchKinds, withSites } from "./search";

const names = new Map([
  ["s1", "Rohini"],
  ["s2", "Dwarka"]
]);

describe("searchKinds", () => {
  it("leaves parties out for a user who cannot view wages", () => {
    expect(searchKinds(true)).toEqual(["workers", "contractors", "parties"]);
    expect(searchKinds(false)).toEqual(["workers", "contractors"]);
  });
});

describe("matching", () => {
  const workers = [{ name: "Ram Kumar", code: "W-12", phone: "9876500000" }];
  const gangs = [{ name: "Salim Gang", phone: null }];
  const parties = [{ name: "शर्मा ट्रेडर्स" }];
  const worker = (q: string) => matching(q, workers, (w) => [w.name, w.code, w.phone]).length;

  it("finds a worker by name, phone and code", () => {
    expect([worker("kumar ram"), worker("98765"), worker("w-12"), worker("shyam")]).toEqual([1, 1, 1, 0]);
  });

  it("finds a contractor and a party by name", () => {
    expect(matching("salim", gangs, (g) => [g.name, g.phone])).toHaveLength(1);
    expect(matching("शर्मा", parties, (p) => [p.name])).toHaveLength(1);
  });

  it("lists everyone for an empty search and cuts a long one to 40 characters", () => {
    expect(worker(searchTerm(undefined))).toBe(1);
    expect(searchTerm("a".repeat(500))).toHaveLength(40);
    expect(worker(searchTerm("a".repeat(500)))).toBe(0);
  });
});

describe("withSites", () => {
  const person = { id: "p1", name: "Ram", detail: "" };

  it("names each site once, in order", () => {
    const links = [
      { key: "p1", site_id: "s1" },
      { key: "p1", site_id: "s2" },
      { key: "p1", site_id: "s1" }
    ];
    expect(withSites([person], links, names)[0]?.sites).toBe("Dwarka, Rohini");
  });

  it("leaves out a site the caller cannot see", () => {
    const [row] = withSites([person], [{ key: "p1", site_id: "hidden" }], names);
    expect(row).toMatchObject({ sites: "", siteIds: [] });
  });
});
