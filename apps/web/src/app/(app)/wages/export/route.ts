import { NextResponse, type NextRequest } from "next/server";
import { xlsxResponse } from "@/lib/export/xlsx-response";
import { t, type Key } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { readFilters, readSort, sortRows } from "@/lib/list/state";
import { supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";
import { filterPeriods, periodSortValues, PERIOD_SORTS } from "@/lib/wages/list";
import { readPeriods } from "@/lib/wages/read";

// The wage periods the page shows, as Excel. A period's own figures are exported from its page.
export async function GET(request: NextRequest) {
  const params = Object.fromEntries(request.nextUrl.searchParams);
  const org = params.org;
  if (!org || !UUID.test(org)) return new NextResponse("Not found", { status: 404 });

  const supabase = await supabaseServer();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) return new NextResponse("Sign in first.", { status: 401 });
  const { data: canView } = await supabase.rpc("can_view_wages", { p_org_id: org });
  if (canView !== true) return new NextResponse("Not found", { status: 404 });

  const lang = await getLang();
  const length = (type: "week" | "month") => t(lang, type === "month" ? "wg.len.month" : "wg.len.week");
  const status = (value: "draft" | "locked") => t(lang, value === "locked" ? "wg.locked" : "wg.draft");
  const periods = filterPeriods(await readPeriods(supabase, org), readFilters(params), (p) => `${p.start_date} ${p.end_date} ${status(p.status)}`);
  const head: Key[] = ["common.from", "common.to", "wg.col.length", "common.status"];
  return xlsxResponse(
    "wage-periods.xlsx",
    "Periods",
    head.map((key) => t(lang, key)),
    sortRows(periods, readSort(params, PERIOD_SORTS, { key: "range", dir: "desc" }), periodSortValues).map((p) => [
      p.start_date,
      p.end_date,
      length(p.period_type),
      status(p.status)
    ])
  );
}
