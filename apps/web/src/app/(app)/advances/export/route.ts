import { NextResponse, type NextRequest } from "next/server";
import { advanceSortValues, readAdvanceList, signedPaise, ADVANCE_SORTS } from "@/lib/advances/list";
import { xlsxResponse } from "@/lib/export/xlsx-response";
import { t, type Key } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { readNames } from "@/lib/list/names";
import { readFilters, readSort, sortRows } from "@/lib/list/state";
import { siteFilter } from "@/lib/sites/filter";
import { supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";
import { formatPaise } from "@/lib/wages/summary";

// The advances the page shows, as Excel. Read as the signed-in user, so RLS decides the rows.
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

  // A hidden user gets no rows, and an empty file would read as no money paid.
  const [{ data: canSee }, { data: siteRow }] = await Promise.all([
    supabase.rpc("can_see_amounts", { p_org_id: org }),
    supabase.from("site_directory").select("id").eq("org_id", org).eq("id", site).maybeSingle()
  ]);
  if (canSee !== true || !siteRow) return new NextResponse("Not found", { status: 404 });

  const list = await readAdvanceList(supabase, org, site, readFilters(params));
  if (list.failed || list.dropped > 0) return new NextResponse("The export could not be made. Try again.", { status: 500 });
  const sorted = sortRows(list.advances, readSort(params, ADVANCE_SORTS, { key: "date", dir: "desc" }), advanceSortValues(list.workerName));
  const names = await readNames(supabase, org, sorted.map((a) => a.recorded_by));

  const lang = await getLang();
  const head: Key[] = ["list.paidOn", "common.worker", "list.amount", "list.note", "list.state", "list.enteredBy"];
  return xlsxResponse(
    "advances.xlsx",
    "Advances",
    head.map((key) => t(lang, key)),
    sorted.map((a) => [
      a.paid_on,
      list.workerName.get(a.worker_id) ?? "",
      formatPaise(signedPaise(a)),
      a.note ?? "",
      a.reverses_id ? t(lang, "list.cancellation") : list.cancelled.has(a.id) ? t(lang, "list.cancelled") : "",
      names.get(a.recorded_by ?? "") ?? ""
    ]),
    [2]
  );
}
