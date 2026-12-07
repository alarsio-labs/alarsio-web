import { t, type Lang } from "@/lib/i18n";

// The fixed list of units a material can have (ADR-015). It is the same list as
// the CHECK on materials.unit, and a test reads the migration to keep the two
// equal. A unit is fixed once the material exists: changing bags to kg would
// silently change what every earlier ledger row means, so a wrong unit means a
// new material.
export const MATERIAL_UNITS = ["nos", "bag", "kg", "tonne", "litre", "cft", "cum", "sqft", "sqm", "rft", "m", "brass", "trip"] as const;

export type MaterialUnit = (typeof MATERIAL_UNITS)[number];

export function isMaterialUnit(value: unknown): value is MaterialUnit {
  return MATERIAL_UNITS.some((u) => u === value);
}

/** For a menu: the plain name, with the code a manager will see elsewhere. */
export function unitLabel(unit: MaterialUnit, lang: Lang = "en"): string {
  return `${t(lang, `unit.${unit}`)} (${unit})`;
}
