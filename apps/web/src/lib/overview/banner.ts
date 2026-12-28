// The alert banner of the company dashboard (#469): what needs the owner now. The counts are
// of today and of now, whichever day the board shows.

const PATHS = { dpr: "/reports", payments: "/payments", edits: "/edits", lowStock: "/materials" } as const;

export type AlertKey = keyof typeof PATHS;
/** A count; null when the page could not check it; left out when this role does not act on it. */
export type AlertCounts = Partial<Record<AlertKey, number | null>>;
export type Alert = { key: AlertKey; n: number; href: string };

/** `unsure` means a count is unknown, so an empty list must not read as "all clear". */
export function banner(counts: AlertCounts, orgId: string): { alerts: Alert[]; unsure: boolean } {
  const keys = Object.keys(PATHS) as AlertKey[];
  return {
    alerts: keys.flatMap((key) => {
      const n = counts[key];
      return n ? [{ key, n, href: `${PATHS[key]}?org=${encodeURIComponent(orgId)}` }] : [];
    }),
    unsure: keys.some((key) => counts[key] === null)
  };
}
