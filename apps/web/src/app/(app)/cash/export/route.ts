import { NextResponse, type NextRequest } from "next/server";
import { readCashStatement } from "@/lib/cash/list";
import { headText } from "@/lib/cash/expense";
import { isCashType, statementTotals } from "@/lib/cash/statement";
import { CASH_SORTS, cashSortValues, cashTypeKey } from "@/lib/cash/view";
import { xlsxResponse } from "@/lib/export/xlsx-response";
import { t, type Key } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { readNames } from "@/lib/list/names";
import { readFilters, readSort, sortRows } from "@/lib/list/state";
import { siteFilter } from "@/lib/sites/filter";
import { supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";
import { formatPaise } from "@/lib/wages/summary";

// The cash statement the page shows, as Excel. Read as the signed-in user, so RLS decides the rows.
export async function GET(request: NextRequest) {
  const params = Object.fromEntries(request.nextUrl.searchParams);
  const org = params.org;
  const site = siteFilter(params.site);
  if (!org || !UUID.test(org) || !site) return new NextResponse("Not found", { status: 404 });

  const supabase = await supabaseServer();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) return new NextResponse("Sign in first.", { status: 401 });

  // A hidden user gets no rows, and an empty file would read as no money spent.
  const [{ data: canSee }, { data: siteRow }] = await Promise.all([
    supabase.rpc("can_see_amounts", { p_org_id: org }),
    supabase.from("site_directory").select("id").eq("org_id", org).eq("id", site).maybeSingle()
  ]);
  if (canSee !== true || !siteRow) return new NextResponse("Not found", { status: 404 });

  const type = isCashType(params.type) ? params.type : "";
  const statement = await readCashStatement(supabase, org, site, readFilters(params), type);
  if (statement.failed || statement.capped) {
    return new NextResponse("The export could not be made. Try a shorter date range.", { status: 500 });
  }
  const lang = await getLang();
  const sorted = sortRows(statement.rows, readSort(params, CASH_SORTS, { key: "date", dir: "desc" }), cashSortValues(lang));
  const names = await readNames(supabase, org, sorted.map((r) => r.recordedBy));
  const totals = statementTotals(sorted);

  const head: Key[] = ["common.date", "cash.type", "cash.name", "list.note", "cash.paidBy", "cash.credit", "cash.debit", "list.enteredBy", "list.state"];
  return xlsxResponse(
    "site-cash.xlsx",
    "Site cash",
    head.map((key) => t(lang, key)),
    [
      ...sorted.map((r) => [
        r.date,
        r.head ? headText(lang, r.head) : t(lang, cashTypeKey(r.type)),
        r.name,
        r.note,
        t(lang, r.source === "office" ? "list.office" : "list.site"),
        formatPaise(r.credit),
        formatPaise(r.debit),
        names.get(r.recordedBy) ?? "",
        r.cancellation ? t(lang, "list.cancellation") : r.cancelled ? t(lang, "list.cancelled") : ""
      ]),
      ["", t(lang, "cash.total"), "", "", "", formatPaise(totals.credit), formatPaise(totals.debit), "", ""],
      ["", t(lang, "cash.balance"), "", "", "", formatPaise(statement.balance), "", "", ""]
    ],
    [5, 6]
  );
}
