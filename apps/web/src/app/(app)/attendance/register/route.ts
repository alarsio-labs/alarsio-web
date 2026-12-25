import { NextResponse, type NextRequest } from "next/server";
import { isEntryRow, isRosterRow, monthDays, MONTH, registerXlsx } from "@/lib/attendance/register";
import { supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";

// PostgREST's default row cap. 40 workers for a month is already over it.
const PAGE = 1000;

/** Every row of a read, keyed on a unique column so a row saved meanwhile cannot shift a page. */
async function readAll<T>(
  page: (after: string | null) => PromiseLike<{ data: unknown; error: unknown }>,
  key: string,
  guard: (v: unknown) => v is T
): Promise<T[] | null> {
  const out: T[] = [];
  let after: string | null = null;
  for (;;) {
    const { data, error } = await page(after);
    // A row that cannot be read must not be missing from a register.
    if (error || !Array.isArray(data) || !data.every(guard)) return null;
    out.push(...data);
    if (data.length < PAGE) return out;
    after = (data[data.length - 1] as Record<string, string>)[key]!;
  }
}

// One site's month register as Excel (#410). Everything is read as the signed-in user,
// so RLS decides what they see; can_view_wages limits the file to owner and accountant.
// GET is safe here: it changes nothing. No amounts, so hidden amounts do not matter.
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const org = q.get("org");
  const site = q.get("site");
  const month = q.get("month");
  if (org === null || !UUID.test(org) || site === null || !UUID.test(site) || month === null || !MONTH.test(month)) {
    return new NextResponse("Not found", { status: 404 });
  }

  const supabase = await supabaseServer();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) {
    const signIn = request.nextUrl.clone();
    signIn.pathname = "/sign-in";
    signIn.search = "";
    signIn.searchParams.set("next", `/wages?org=${org}`);
    return NextResponse.redirect(signIn, 303);
  }

  const [{ data: canView }, { data: siteRow }] = await Promise.all([
    supabase.rpc("can_view_wages", { p_org_id: org }),
    supabase.from("site_directory").select("name").eq("id", site).eq("org_id", org).maybeSingle()
  ]);
  const siteName = (siteRow as { name?: unknown } | null)?.name;
  if (canView !== true || typeof siteName !== "string") return new NextResponse("Not found", { status: 404 });

  const days = monthDays(month);
  const [roster, entries] = await Promise.all([
    readAll(
      (after) => {
        const query = supabase
          .from("worker_roster")
          .select("assignment_id, worker_id, worker_code, name, trade, assigned_at, unassigned_at")
          .eq("org_id", org)
          .eq("site_id", site)
          .order("assignment_id")
          .limit(PAGE);
        return after === null ? query : query.gt("assignment_id", after);
      },
      "assignment_id",
      isRosterRow
    ),
    readAll(
      (after) => {
        const query = supabase
          .from("attendance_month_entries")
          .select("entry_id, worker_id, work_date, status, overtime_hours, day_status")
          .eq("org_id", org)
          .eq("site_id", site)
          .gte("work_date", days[0]!)
          .lte("work_date", days[days.length - 1]!)
          .order("entry_id")
          .limit(PAGE);
        return after === null ? query : query.gt("entry_id", after);
      },
      "entry_id",
      isEntryRow
    )
  ]);
  const failed = () => new NextResponse("The export could not be made. Try again.", { status: 500 });
  if (!roster || !entries) return failed();

  let file: Uint8Array;
  try {
    file = registerXlsx(siteName, month, roster, entries);
  } catch {
    return failed();
  }

  // A header is ASCII only; a site named in Hindi falls back to its id.
  const slug = siteName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || site.slice(0, 8);
  return new NextResponse(new Blob([file as BlobPart]), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="attendance-${slug}-${month}.xlsx"`,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff"
    }
  });
}
