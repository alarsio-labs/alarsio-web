import { describe, expect, it } from "vitest";
import { scrubUrl } from "./scrub-url";

describe("scrubUrl", () => {
  it("removes an invite token", () => {
    expect(scrubUrl("https://alarsio.com/invite/abc123")).toBe("https://alarsio.com/invite/[token]");
  });

  it("removes the query and the hash", () => {
    expect(scrubUrl("https://alarsio.com/sign-in?next=%2Finvite%2Fabc123#x")).toBe("https://alarsio.com/sign-in");
  });

  it("leaves a plain page alone", () => {
    expect(scrubUrl("https://alarsio.com/demo")).toBe("https://alarsio.com/demo");
  });
});
