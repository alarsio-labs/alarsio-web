import type { SupabaseClient } from "@supabase/supabase-js";
import { matchesText } from "@/lib/app/search";
import type { ListFilters } from "@/lib/list/state";
import { toAdvanceRow, toRosterRow, type AdvanceRow, type RosterRow } from "./rows";

// The advances of one site, for the page and its Excel file. Read as the signed-in user,
// so RLS decides what comes back.

export const ADVANCE_LIMIT = 500;
export const ADVANCE_SORTS = ["date", "worker", "amount"] as const;

export type ListAdvance = AdvanceRow & { recorded_by: string | null };

/** A cancellation counts against the total. */
export const signedPaise = (a: AdvanceRow) => (a.reverses_id ? -a.amount_paise : a.amount_paise);

export const advanceSortValues = (workerName: Map<string, string>) => ({
  date: (a: ListAdvance) => a.paid_on,
  worker: (a: ListAdvance) => workerName.get(a.worker_id) ?? "",
  amount: (a: ListAdvance) => signedPaise(a)
});

export async function readAdvanceList(supabase: SupabaseClient, orgId: string, siteId: string, filters: ListFilters) {
  // A cancellation has the same day as its advance, so a date range keeps the pair together.
  let query = supabase
    .from("worker_advances")
    .select("id, worker_id, paid_on, amount_paise, note, reverses_id, recorded_by")
    .eq("site_id", siteId);
  if (filters.from) query = query.gte("paid_on", filters.from);
  if (filters.to) query = query.lte("paid_on", filters.to);
  if (filters.person) query = query.eq("worker_id", filters.person);

  const [advanceRead, rosterRead] = await Promise.all([
    query.order("paid_on", { ascending: false }).order("created_at", { ascending: false }).limit(ADVANCE_LIMIT),
    supabase.from("worker_roster").select("worker_id, name, unassigned_at").eq("org_id", orgId).eq("site_id", siteId)
  ]);

  const data: unknown[] = advanceRead.data ?? [];
  const all = data.flatMap((v): ListAdvance[] => {
    const row = toAdvanceRow(v);
    if (!row) return [];
    const by = (v as { recorded_by?: unknown }).recorded_by;
    return [{ ...row, recorded_by: typeof by === "string" ? by : null }];
  });
  const rosterData: unknown[] = rosterRead.data ?? [];
  const roster = rosterData.map(toRosterRow).filter((r): r is RosterRow => r !== null);
  const workerName = new Map(roster.map((r) => [r.worker_id, r.name]));

  return {
    advances: all.filter((a) => matchesText(filters.q, workerName.get(a.worker_id), a.note)),
    // An advance is cancelled once, so a row another row points at is not cancelled again.
    cancelled: new Set(all.flatMap((a) => (a.reverses_id ? [a.reverses_id] : []))),
    roster,
    workerName,
    dropped: data.length - all.length + rosterData.length - roster.length,
    capped: data.length >= ADVANCE_LIMIT,
    failed: Boolean(advanceRead.error || rosterRead.error)
  };
}
