// Sub-items and debit vouchers (#477): grouping for the page, and reading what a manager typed.

/** Each parent followed by its sub-items, both kept in the order given. */
export function groupByParent<T extends { material_id: string }>(rows: readonly T[], parentOf: ReadonlyMap<string, string>): T[] {
  const shown = new Set(rows.map((r) => r.material_id));
  const isChild = (r: T) => shown.has(parentOf.get(r.material_id) ?? "");
  return rows.filter((r) => !isChild(r)).flatMap((p) => [p, ...rows.filter((r) => parentOf.get(r.material_id) === p.material_id)]);
}

/** A sub-item carries its parent's name, so it reads alone on a phone: "Steel 12 mm". */
export function subItemName(parent: string, name: string): string {
  return name.toLowerCase().startsWith(parent.toLowerCase()) ? name : `${parent} ${name}`;
}

export type Destination = { p_to_material_id: string } | { p_party_id: string };

/** "m:<material id>" or "p:<party id>", as the destination list sends it. */
export function parseDestination(v: unknown, isId: (s: string) => boolean): Destination | null {
  if (typeof v !== "string") return null;
  const id = v.slice(2);
  if (!isId(id)) return null;
  if (v.startsWith("m:")) return { p_to_material_id: id };
  return v.startsWith("p:") ? { p_party_id: id } : null;
}

export function voucherErrorCode(sqlstate: string | undefined) {
  if (sqlstate === "42501") return "voucher_forbidden" as const;
  if (sqlstate === "22023") return "voucher_input" as const;
  if (sqlstate === "23505") return "voucher_done" as const;
  return "generic" as const;
}
