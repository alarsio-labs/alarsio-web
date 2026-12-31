import { describe, expect, it } from "vitest";
import { MAX_TILT, tiltAt } from "./tilt";

const box = { left: 100, top: 50, width: 400, height: 200 };

describe("tiltAt", () => {
  it("stays flat at the centre", () => {
    const { rx, ry } = tiltAt(300, 150, box);
    expect(Math.abs(rx)).toBe(0);
    expect(Math.abs(ry)).toBe(0);
  });

  it("leans towards the corner under the pointer", () => {
    expect(tiltAt(500, 50, box)).toEqual({ rx: MAX_TILT, ry: MAX_TILT });
    expect(tiltAt(100, 250, box)).toEqual({ rx: -MAX_TILT, ry: -MAX_TILT });
  });

  it("never leans past the limit", () => {
    expect(tiltAt(9000, -9000, box)).toEqual({ rx: MAX_TILT, ry: MAX_TILT });
  });

  it("stays flat for a card with no size", () => {
    const { rx, ry } = tiltAt(5, 5, { left: 0, top: 0, width: 0, height: 0 });
    expect(Math.abs(rx)).toBe(0);
    expect(Math.abs(ry)).toBe(0);
  });
});
