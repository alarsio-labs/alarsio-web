import { describe, expect, it } from "vitest";
import { distanceLine } from "./labels";

describe("distanceLine", () => {
  it("rounds the distance and says it is from the site pin", () => {
    expect(distanceLine(120.5, "gate was shut")).toBe("121 m from the site pin");
    expect(distanceLine("340.4", null)).toBe("340 m from the site pin");
  });
  it("has no line when there is no distance", () => {
    expect(distanceLine(null, null)).toBeNull();
  });
  it("has no line for a visit sent without a location, whose 0,0 distance is not real", () => {
    expect(distanceLine(8123456.7, "Location not shared: GPS was off")).toBeNull();
  });
  it("still shows the distance when the supervisor only mentions the location", () => {
    expect(distanceLine(300, "Location not good here")).toBe("300 m from the site pin");
  });
});
