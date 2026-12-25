export type OvertimeRow = { site_id: string; overtime_hours: number };

export const isOvertimeRow = (v: unknown): v is OvertimeRow =>
  typeof v === "object" && v !== null && "site_id" in v && typeof v.site_id === "string" && "overtime_hours" in v && typeof v.overtime_hours === "number";

// Overtime hours marked on the day, per site, approved or not (#409). Summed in
// hundredths, so 0.1 + 0.2 stays 0.3. Hours only: no amount is read here.
export function overtimeBySite(rows: readonly OvertimeRow[]): Map<string, number> {
  const hundredths = new Map<string, number>();
  for (const r of rows) hundredths.set(r.site_id, (hundredths.get(r.site_id) ?? 0) + Math.round(r.overtime_hours * 100));
  return new Map([...hundredths].map(([site, h]) => [site, h / 100]));
}
