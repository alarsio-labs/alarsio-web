import { describe, expect, it } from "vitest";
import { createLimiter } from "./rate-limit";

const HOUR = 3_600_000;

describe("createLimiter", () => {
  it("allows the limit, then refuses until the window ends", () => {
    const allow = createLimiter(2, HOUR);
    expect([allow("a", 0), allow("a", 1), allow("a", 2)]).toEqual([true, true, false]);
    expect(allow("a", HOUR - 1)).toBe(false);
    expect(allow("a", HOUR)).toBe(true);
  });

  it("counts each key alone", () => {
    const allow = createLimiter(1, HOUR);
    expect([allow("a", 0), allow("b", 0), allow("a", 0)]).toEqual([true, true, false]);
  });
});
