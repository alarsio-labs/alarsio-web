import type { SupabaseClient } from "@supabase/supabase-js";
import type { ListFilters } from "@/lib/list/state";
import { bookBalance, statementRows, type AdvanceLine, type BookRow, type CashEntry, type CashType } from "./statement";

// The cash statement of one site, for the page and its Excel file. Read as the signed-in user,
// so RLS decides what comes back.

export const CASH_LIMIT = 1000;

export async function readCashStatement(
  supabase: SupabaseClient,
  orgId: string,
  siteId: string,
  filters: ListFilters,
  type: CashType | ""
) {
  // A cancellation has the same day as its entry, so a date range keeps the pair together.
  let entryQuery = supabase
    .from("cash_entries")
    .select("id, entry_date, category, amount_paise, note, reverses_id, source, recorded_by, head, quantity, rate_paise")
    .eq("site_id", siteId);
  let advanceQuery = supabase
    .from("worker_advance_lines")
    .select("id, worker_id, paid_on, amount_paise, note, reverses_id, recorded_by")
    .eq("site_id", siteId);
  if (filters.from) {
    entryQuery = entryQuery.gte("entry_date", filters.from);
    advanceQuery = advanceQuery.gte("paid_on", filters.from);
  }
  if (filters.to) {
    entryQuery = entryQuery.lte("entry_date", filters.to);
    advanceQuery = advanceQuery.lte("paid_on", filters.to);
  }

  // The balance is all time up to the end date: whole months, then the days of the last month.
  const lastMonth = filters.to ? `${filters.to.slice(0, 7)}-01` : "";
  const book = (view: "cash_book_totals" | "cash_book_days") =>
    supabase.from(view).select("in_paise, out_paise, advances_paise").eq("org_id", orgId).eq("site_id", siteId);

  const reads = await Promise.all([
    entryQuery.order("entry_date", { ascending: false }).order("created_at", { ascending: false }).limit(CASH_LIMIT),
    advanceQuery.order("paid_on", { ascending: false }).limit(CASH_LIMIT),
    lastMonth ? book("cash_book_totals").lt("month", lastMonth) : book("cash_book_totals"),
    lastMonth ? book("cash_book_days").gte("day", lastMonth).lte("day", filters.to) : Promise.resolve({ data: [], error: null }),
    supabase.from("worker_roster").select("worker_id, name").eq("org_id", orgId).eq("site_id", siteId),
    supabase.from("contractor_payment_lines").select("id, contractor_id").eq("site_id", siteId),
    supabase.from("labour_contractors").select("id, name").eq("org_id", orgId),
    supabase.from("payment_requests").select("id, party_id, cash_entry_id").eq("site_id", siteId).not("cash_entry_id", "is", null),
    supabase.from("parties").select("id, name").eq("org_id", orgId)
  ]);
  const [entryRead, advanceRead, monthRead, dayRead, rosterRead, gangRead, contractorRead, requestRead, partyRead] = reads;

  const entries = (entryRead.data ?? []) as CashEntry[];
  const advances = (advanceRead.data ?? []) as AdvanceLine[];
  const contractorName = new Map((contractorRead.data ?? []).map((c) => [c.id as string, c.name as string]));
  const partyName = new Map((partyRead.data ?? []).map((p) => [p.id as string, p.name as string]));
  const requests = (requestRead.data ?? []) as { id: string; party_id: string; cash_entry_id: string }[];
  // A contractor payment's id is its cash entry's; a paid request points at the entry it wrote.
  const entryName = new Map<string, string>([
    ...(gangRead.data ?? []).map((g): [string, string] => [g.id as string, contractorName.get(g.contractor_id as string) ?? ""]),
    ...requests.map((r): [string, string] => [r.cash_entry_id, partyName.get(r.party_id) ?? ""])
  ]);
  const rows = statementRows(entries, advances, {
    entry: entryName,
    worker: new Map((rosterRead.data ?? []).map((w) => [w.worker_id as string, w.name as string]))
  });

  return {
    rows: type ? rows.filter((r) => r.type === type) : rows,
    balance: bookBalance([...(monthRead.data ?? []), ...(dayRead.data ?? [])] as BookRow[]),
    /** Cash entry id to the payment request it paid, whose photos it shows. */
    requestOf: new Map(requests.map((r) => [r.cash_entry_id, r.id])),
    capped: entries.length >= CASH_LIMIT || advances.length >= CASH_LIMIT,
    failed: reads.some((r) => Boolean(r.error))
  };
}

export const PHOTO_URL_SECONDS = 3600;

/**
 * Payment request or expense id to short-lived links to its photos. A failure gives no links, so the
 * list still loads.
 */
export async function readRecordPhotos(supabase: SupabaseClient, siteId: string | null, recordIds: readonly string[]) {
  const links = new Map<string, string[]>();
  if (recordIds.length === 0) return { links, failed: false };
  const all = supabase.from("money_photos").select("request_id, cash_entry_id, storage_path").order("created_at");
  // With no site, the ids are request ids. They go in the URL, so a long list reads by its site.
  const { data, error } = await (siteId ? all.eq("site_id", siteId).is("bill_id", null) : all.in("request_id", recordIds));
  const wanted = new Set(recordIds);
  const photos = ((data ?? []) as { request_id: string | null; cash_entry_id: string | null; storage_path: string }[])
    .map((p) => ({ record: p.request_id ?? p.cash_entry_id ?? "", storage_path: p.storage_path }))
    .filter((p) => wanted.has(p.record));
  if (error || photos.length === 0) return { links, failed: Boolean(error) };

  const signed = await supabase.storage.from("money-photos").createSignedUrls(photos.map((p) => p.storage_path), PHOTO_URL_SECONDS);
  const urlOf = new Map((signed.data ?? []).flatMap((s) => (s.signedUrl && s.path ? [[s.path, s.signedUrl] as const] : [])));
  for (const photo of photos) {
    const url = urlOf.get(photo.storage_path);
    if (url) links.set(photo.record, [...(links.get(photo.record) ?? []), url]);
  }
  return { links, failed: urlOf.size < photos.length };
}
