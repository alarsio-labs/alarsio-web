import type { SupabaseClient } from "@supabase/supabase-js";
import { readAll } from "@/lib/app/read-all";
import { matchesText } from "@/lib/app/search";
import type { ListFilters } from "@/lib/list/state";
import { isSiteRow, rows } from "@/lib/reports/rows";
import { isPartyRow, isPaymentRow, type PaymentRow } from "./rows";

// The payment requests of an organisation, for the page and its Excel file. Read as the
// signed-in user, so RLS decides what comes back.

export const PAYMENT_LIMIT = 500;
// A search reads this far back, then shows the newest PAYMENT_LIMIT matches.
const SEARCH_LIMIT = 10_000;
export const PAYMENT_SORTS = ["when", "site", "party", "amount"] as const;

export const paymentSortValues = (siteName: Map<string, string>, partyName: Map<string, string>) => ({
  when: (r: PaymentRow) => r.requested_at,
  site: (r: PaymentRow) => siteName.get(r.site_id) ?? "",
  party: (r: PaymentRow) => partyName.get(r.party_id) ?? "",
  amount: (r: PaymentRow) => r.amount_paise
});

export const sumPaise = (list: readonly PaymentRow[]) => list.reduce((sum, r) => sum + r.amount_paise, 0);

export async function readPaymentList(supabase: SupabaseClient, orgId: string, filters: ListFilters, siteId: string | null) {
  // Read apart, so a long history never pushes an old waiting request off the page.
  const requests = () => {
    let query = supabase
      .from("payment_request_status")
      .select("id, site_id, party_id, amount_paise, note, status, requested_at, reviewed_at, reason, requested_by")
      .eq("org_id", orgId);
    if (siteId) query = query.eq("site_id", siteId);
    if (filters.person) query = query.eq("party_id", filters.person);
    // Days are India days (ADR-021).
    if (filters.from) query = query.gte("requested_at", `${filters.from}T00:00:00+05:30`);
    if (filters.to) query = query.lte("requested_at", `${filters.to}T23:59:59.999999+05:30`);
    return query;
  };
  // The search matches party and site names, so it is done here, over more than one page.
  const limit = filters.q ? SEARCH_LIMIT : PAYMENT_LIMIT;
  const [pendingRead, decidedRead, partyRead, siteRead] = await Promise.all([
    readAll((a, b) => requests().eq("status", "pending").order("requested_at").order("id").range(a, b), limit),
    readAll((a, b) => requests().neq("status", "pending").order("requested_at", { ascending: false }).order("id").range(a, b), limit),
    readAll((a, b) => supabase.from("parties").select("id, name").eq("org_id", orgId).order("name").order("id").range(a, b)),
    supabase.from("site_directory").select("id, name, status").eq("org_id", orgId).order("name")
  ]);

  const parties = rows(partyRead.data, isPartyRow);
  const sites = rows(siteRead.data, isSiteRow);
  const partyName = new Map(parties.map((p) => [p.id, p.name]));
  const siteName = new Map(sites.map((s) => [s.id, s.name]));
  const pending = rows(pendingRead.data, isPaymentRow);
  const decided = rows(decidedRead.data, isPaymentRow);
  const found = (r: PaymentRow) => matchesText(filters.q, r.note, partyName.get(r.party_id), siteName.get(r.site_id));

  const matches = decided.filter(found);

  return {
    pending: pending.filter(found),
    decided: matches.slice(0, PAYMENT_LIMIT),
    parties,
    sites,
    partyName,
    siteName,
    dropped: (pendingRead.data?.length ?? 0) + (decidedRead.data?.length ?? 0) - pending.length - decided.length,
    capped: matches.length > PAYMENT_LIMIT || (decidedRead.data?.length ?? 0) >= limit,
    pendingFailed: Boolean(pendingRead.error),
    decidedFailed: Boolean(decidedRead.error)
  };
}
