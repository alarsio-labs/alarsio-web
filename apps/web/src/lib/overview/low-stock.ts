// The names the dashboard banner lists under its low-stock alert (#477).

/** "Cement (Site 1), Sand (Site 2)", cut to `max` with the number left over. */
export function lowStockNames(
  rows: readonly unknown[],
  siteName: ReadonlyMap<string, string>,
  max = 5
): { names: string; more: number } {
  const all = rows.flatMap((r) => {
    const { name, site_id } = (r ?? {}) as { name?: unknown; site_id?: unknown };
    if (typeof name !== "string" || typeof site_id !== "string") return [];
    const site = siteName.get(site_id);
    return site ? [`${name} (${site})`] : [name];
  });
  return { names: all.slice(0, max).join(", "), more: Math.max(0, all.length - max) };
}
