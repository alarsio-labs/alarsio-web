import { describe, expect, it } from "vitest";
import { dayParam, hrefWith, pageSlice, readFilters, readPage, readSort, sortRows } from "./state";

const UID = "0fe85e14-1111-4222-8333-444455556666";

describe("filters", () => {
  it("keeps real days, a person id and a safe search word", () => {
    expect(readFilters({ from: "2026-12-01", to: "2026-12-31", person: UID, q: "Ravi <b>" })).toEqual({
      from: "2026-12-01",
      to: "2026-12-31",
      person: UID,
      q: "Ravi b"
    });
  });

  it("drops anything else", () => {
    expect(readFilters({ from: "01-12-2026", to: ["2026-12-31"], person: "x", q: undefined })).toEqual({ from: "", to: "", person: "", q: "" });
    expect(dayParam("2026-02-30")).toBe("");
    expect(dayParam("2026-13-01")).toBe("");
  });
});

describe("sort", () => {
  const rows = [{ name: "b", n: 2 }, { name: "a", n: 10 }, { name: "c", n: 2 }];
  const values = { name: (r: (typeof rows)[number]) => r.name, n: (r: (typeof rows)[number]) => r.n };

  it("sorts numbers as numbers and keeps ties in order", () => {
    expect(sortRows(rows, { key: "n", dir: "asc" }, values).map((r) => r.name)).toEqual(["b", "c", "a"]);
    expect(sortRows(rows, { key: "name", dir: "desc" }, values).map((r) => r.name)).toEqual(["c", "b", "a"]);
  });

  it("reads only a known key from the URL, per table", () => {
    const fallback = { key: "name", dir: "asc" as const };
    expect(readSort({ sort: "n", dir: "desc" }, ["name", "n"], fallback)).toEqual({ key: "n", dir: "desc" });
    expect(readSort({ sort: "secret" }, ["name"], fallback)).toEqual(fallback);
    expect(readSort({ psort: "n" }, ["n"], fallback, "p")).toEqual({ key: "n", dir: "asc" });
  });
});

describe("paging", () => {
  it("clamps the page", () => {
    expect(pageSlice(60, 3, 25)).toEqual({ page: 3, pages: 3, start: 50, end: 75 });
    expect(pageSlice(60, 9, 25).page).toBe(3);
    expect(pageSlice(0, 1, 25)).toEqual({ page: 1, pages: 1, start: 0, end: 25 });
    expect(readPage({ page: "-2" })).toBe(1);
    expect(readPage({ ppage: "4" }, "p")).toBe(4);
  });
});

describe("hrefWith", () => {
  it("keeps the query, applies changes and drops one-off messages", () => {
    expect(hrefWith("/payments", { org: "o", q: "a b", saved: "1", page: "2" }, { page: null, sort: "amount" })).toBe(
      "/payments?org=o&q=a+b&sort=amount"
    );
  });
});
