import { NextResponse, type NextRequest } from "next/server";
import { xlsxResponse } from "@/lib/export/xlsx-response";
import { t, type Key } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { readNames } from "@/lib/list/names";
import { readFilters, readSort, sortRows } from "@/lib/list/state";
import { paymentSortValues, readPaymentList, PAYMENT_SORTS } from "@/lib/payments/list";
import { siteFilter } from "@/lib/sites/filter";
import { supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";
import { formatPaise } from "@/lib/wages/summary";
import { dayOfInstant } from "@/lib/dates";

// The payment requests the page shows, waiting first, as Excel.
export async function GET(request: NextRequest) {
  const params = Object.fromEntries(request.nextUrl.searchParams);
  const org = params.org;
  if (!org || !UUID.test(org)) return new NextResponse("Not found", { status: 404 });

  const supabase = await supabaseServer();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) return new NextResponse("Sign in first.", { status: 401 });

  const [{ data: canView }, { data: canSee }] = await Promise.all([
    supabase.rpc("can_view_wages", { p_org_id: org }),
    supabase.rpc("can_see_amounts", { p_org_id: org })
  ]);
  // A hidden user gets no rows, and an empty file would read as nothing asked.
  if (canView !== true || canSee !== true) return new NextResponse("Not found", { status: 404 });

  const list = await readPaymentList(supabase, org, readFilters(params), siteFilter(params.site));
  if (list.pendingFailed || list.decidedFailed || list.dropped > 0) {
    return new NextResponse("The export could not be made. Try again.", { status: 500 });
  }
  const values = paymentSortValues(list.siteName, list.partyName);
  const all = [
    ...sortRows(list.pending, readSort(params, PAYMENT_SORTS, { key: "when", dir: "asc" }, "p"), values),
    ...sortRows(list.decided, readSort(params, PAYMENT_SORTS, { key: "when", dir: "desc" }), values)
  ];
  const names = await readNames(supabase, org, all.map((r) => r.requested_by ?? null));

  const lang = await getLang();
  const head: Key[] = ["list.asked", "common.site", "list.party", "list.amount", "list.note", "common.status", "common.reason", "list.enteredBy"];
  return xlsxResponse(
    "payment-requests.xlsx",
    "Payments",
    head.map((key) => t(lang, key)),
    all.map((r) => [
      dayOfInstant(r.requested_at),
      list.siteName.get(r.site_id) ?? "",
      list.partyName.get(r.party_id) ?? "",
      formatPaise(r.amount_paise),
      r.note ?? "",
      r.status,
      r.reason ?? "",
      names.get(r.requested_by ?? "") ?? ""
    ]),
    [3]
  );
}
