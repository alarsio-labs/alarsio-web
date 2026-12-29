// Vehicles and fuel (ADR-092, #480). Reads what the office typed, and what the views return.

export type VehicleRow = {
  id: string;
  site_id: string;
  name: string;
  number: string | null;
  ownership: "own" | "rented";
  rate_unit: "day" | "hour";
  meter: "km" | "hour";
  party_name: string | null;
  rate_paise: number | null;
  worked: number;
  cost_paise: number | null;
  litres: number;
  mileage: number | null;
};
export type DayLine = {
  id: string;
  site_id: string;
  vehicle_id: string;
  name: string;
  rate_unit: "day" | "hour";
  work_date: string;
  quantity: number;
  meter_reading: number | null;
  note: string | null;
  reverses_id: string | null;
  cancelled: boolean;
  amount_paise: number | null;
};
export type FuelLine = {
  id: string;
  site_id: string;
  kind: "purchase" | "issue";
  entry_date: string;
  litres: number;
  vehicle_id: string | null;
  vehicle_name: string | null;
  party_id: string | null;
  party_name: string | null;
  note: string | null;
  reverses_id: string | null;
  cancelled: boolean;
  amount_paise: number | null;
};
export type Stock = { site_id: string; in_litres: number; out_litres: number; stock_litres: number };

export const VEHICLE_SELECT =
  "id, site_id, name, number, ownership, rate_unit, meter, party_name, rate_paise, worked, cost_paise, litres, mileage";
export const DAY_SELECT =
  "id, site_id, vehicle_id, name, rate_unit, work_date, quantity, meter_reading, note, reverses_id, cancelled, amount_paise";
export const FUEL_SELECT =
  "id, site_id, kind, entry_date, litres, vehicle_id, vehicle_name, party_id, party_name, note, reverses_id, cancelled, amount_paise";
export const STOCK_SELECT = "site_id, in_litres, out_litres, stock_litres";

export const TABS = ["vehicles", "days", "fuel"] as const;

export const oneOf = <T extends string>(v: unknown, list: readonly T[]): T | null => list.find((x) => x === v) ?? null;

/** Litres over every site the caller can see. Two decimals, so floats never show a long tail. */
export function sumStock(rows: readonly Stock[]) {
  const sum = (key: "in_litres" | "out_litres" | "stock_litres") =>
    rows.reduce((total, r) => total + Math.round(Number(r[key]) * 100), 0) / 100;
  return { in: sum("in_litres"), out: sum("out_litres"), stock: sum("stock_litres") };
}

export function vehicleErrorCode(sqlstate: string | undefined) {
  if (sqlstate === "42501") return "vehicle_forbidden" as const;
  if (sqlstate === "PS411") return "vehicle_off" as const;
  if (sqlstate === "PS410") return "vehicle_backdated" as const;
  if (sqlstate === "55000") return "vehicle_archived" as const;
  if (sqlstate === "23505") return "vehicle_taken" as const;
  if (sqlstate === "22023" || sqlstate === "23514") return "vehicle_input" as const;
  return "generic" as const;
}
