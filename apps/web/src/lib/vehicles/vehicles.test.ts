import { describe, expect, it } from "vitest";
import { oneOf, sumStock, vehicleErrorCode } from "./vehicles";

describe("fuel stock over sites", () => {
  it("adds litres without a float tail", () => {
    const rows = [
      { site_id: "a", in_litres: 0.1, out_litres: 0, stock_litres: 0.1 },
      { site_id: "b", in_litres: 0.2, out_litres: 1, stock_litres: -0.8 }
    ];
    expect(sumStock(rows)).toEqual({ in: 0.3, out: 1, stock: -0.7 });
    expect(sumStock([])).toEqual({ in: 0, out: 0, stock: 0 });
  });
});

describe("the form and its errors", () => {
  it("takes only a listed choice", () => {
    expect(oneOf("rented", ["own", "rented"])).toBe("rented");
    expect(oneOf("leased", ["own", "rented"])).toBeNull();
  });

  it("names the refusals the database raises", () => {
    expect(vehicleErrorCode("PS411")).toBe("vehicle_off");
    expect(vehicleErrorCode("23505")).toBe("vehicle_taken");
    expect(vehicleErrorCode("23514")).toBe("vehicle_input");
    expect(vehicleErrorCode(undefined)).toBe("generic");
  });
});
