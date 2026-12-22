// Work item id to quantity done, as daily_reports.work_quantities holds it (ADR-086).
export type Quantities = Record<string, number>;

export const isQuantities = (v: unknown): v is Quantities =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && Object.values(v).every((q) => typeof q === 'number' && Number.isFinite(q));
