import { describe, expect, it } from "vitest";
import { siteFilter } from "./filter";

const id = "b49e1a2c-3d4f-4a5b-8c6d-7e8f9a0b1c2d";

describe("siteFilter", () => {
  it("passes a site id", () => {
    expect(siteFilter(id)).toBe(id);
  });

  it("gives null for a missing, empty or malformed value", () => {
    for (const bad of [undefined, "", "all", "b49e", `${id}x`, id.toUpperCase(), ` ${id}`]) expect(siteFilter(bad)).toBeNull();
  });

  it("gives null for a repeated parameter", () => {
    expect(siteFilter([id, id])).toBeNull();
  });
});
