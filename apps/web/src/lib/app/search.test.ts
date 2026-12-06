import { describe, expect, it } from "vitest";
import { matchesText, searchTerm } from "./search";

describe("searchTerm", () => {
  it("keeps names, codes and phone digits", () => {
    expect(searchTerm("  Ravi Kumar ")).toBe("Ravi Kumar");
    expect(searchTerm("W-010")).toBe("W-010");
    expect(searchTerm("+91 98765")).toBe("+91 98765");
    expect(searchTerm("रवि")).toBe("रवि");
  });

  it("drops characters that would change the filter, and long input", () => {
    expect(searchTerm("a,b)(%_*\\.x")).toBe("abx");
    expect(searchTerm("x".repeat(60))).toHaveLength(40);
  });

  it("is empty for anything that is not text", () => {
    expect(searchTerm(undefined)).toBe("");
    expect(searchTerm(["a"])).toBe("");
    expect(searchTerm("%%")).toBe("");
  });
});

describe("matchesText", () => {
  it("matches everything for an empty search", () => {
    expect(matchesText("", "Cement")).toBe(true);
  });

  it("ignores case and looks in every field", () => {
    expect(matchesText("CEMENT", "Cement 53 grade")).toBe(true);
    expect(matchesText("ravi", "W-001", "Ravi Kumar")).toBe(true);
  });

  it("needs every word to match, in any order", () => {
    expect(matchesText("grade cement", "Cement 53 grade")).toBe(true);
    expect(matchesText("cement steel", "Cement 53 grade")).toBe(false);
  });

  it("skips empty fields", () => {
    expect(matchesText("null", null, undefined, "Sand")).toBe(false);
    expect(matchesText("sand", null, "Sand")).toBe(true);
  });
});
