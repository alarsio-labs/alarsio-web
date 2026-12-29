// The add-on modules an owner can switch (ADR-092). Only add-ons that are built are listed:
// a switch for an unbuilt one would do nothing. Core modules have no switch.
export const ADD_ONS = ["other_expenses", "material_requests", "store", "subcontractors", "vehicles", "team_tasks", "company_invoice"] as const;
export type AddOn = (typeof ADD_ONS)[number];

export const isAddOn = (v: unknown): v is AddOn => ADD_ONS.some((m) => m === v);

/** The add-ons that are on. No row means off, and a row for an add-on this build does not know is skipped. */
export function modulesOn(rows: readonly { module: string; enabled: boolean }[]): Set<AddOn> {
  return new Set(rows.filter((r) => r.enabled).map((r) => r.module).filter(isAddOn));
}
