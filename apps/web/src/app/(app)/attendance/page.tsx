import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";
import { isSiteRow, rows } from "@/lib/reports/rows";
import { parseAttendanceFilters } from "@/lib/attendance/filters";
import { buildRows, filterRows, sortRows } from "@/lib/attendance/list";
import { flagLabel } from "@/lib/attendance/labels";
import { isDayRow, isExceptionRow } from "@/lib/attendance/rows";
import { dayTag } from "@/lib/attendance/screen";
import { dayLabel } from "@/lib/app/dates";
import { matchesText, searchTerm } from "@/lib/app/search";
import { t as tr } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { inputClass } from "@/components/form";
import { Card } from "@/components/app/card";
import { SiteTabs } from "@/components/app/site-tabs";
import { DataTable } from "@/components/app/data-table";
import { Notice } from "@/components/app/notice";
import { PageHead } from "@/components/app/page-head";
import { StatusTag } from "@/components/app/status-tag";

// 31 days of 20 sites is 620 days, so the day cap is never reached at the scale
// the product is built for. Geofence and not-closed rows are many per day, so their
// cap can be. They are read apart from the rows a review depends on (a waiting
// correction, an edited rejected day), so a full flood of geofence rows can never
// push those out, and each query is ordered, so a cap cuts the oldest rows.
const DAY_LIMIT = 1000;
const REVIEW_EXCEPTION_LIMIT = 1000;
const FLAG_EXCEPTION_LIMIT = 1000;

export async function generateMetadata() {
  return { title: tr(await getLang(), "att.title") };
}

export default async function AttendancePage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const lang = await getLang();
  const t = (key: Parameters<typeof tr>[1], vars?: Parameters<typeof tr>[2]) => tr(lang, key, vars);
  const params = await searchParams;
  const org = params.org;
  if (typeof org !== "string" || !UUID.test(org)) redirect("/dashboard");

  const supabase = await supabaseServer();
  const {
    data: { user }
  } = await getAuthUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(`/attendance?org=${org}`)}`);

  const f = parseAttendanceFilters(params, new Date());

  // Everything below runs as the signed-in user: RLS shows a reviewer every site of
  // the organisation, a supervisor only theirs, and nothing from another organisation.
  let days = supabase
    .from("attendance_days")
    .select("id, site_id, attendance_date, status, recorded_by, reviewed_at, review_reason")
    .eq("org_id", org)
    .gte("attendance_date", f.from)
    .lte("attendance_date", f.to)
    .order("attendance_date", { ascending: false })
    .order("id")
    .limit(DAY_LIMIT);
  // day_awaiting_review repeats an open day, so it is never read.
  const exceptionQuery = (kinds: string[], limit: number) =>
    supabase
      .from("site_exceptions")
      .select("site_id, exception_date, kind, source_id, worker_id, reason, distance_m, changed_since_review")
      .eq("org_id", org)
      .in("kind", kinds)
      .gte("exception_date", f.from)
      .lte("exception_date", f.to)
      .order("exception_date", { ascending: false })
      .order("source_id")
      .limit(limit);
  let reviewExceptions = exceptionQuery(["correction_pending", "day_rejected"], REVIEW_EXCEPTION_LIMIT);
  let flagExceptions = exceptionQuery(["geofence_check_in", "geofence_check_out", "visit_not_closed"], FLAG_EXCEPTION_LIMIT);
  if (f.site) {
    days = days.eq("site_id", f.site);
    reviewExceptions = reviewExceptions.eq("site_id", f.site);
    flagExceptions = flagExceptions.eq("site_id", f.site);
  }
  if (f.status === "open" || f.status === "rejected" || f.status === "approved") days = days.eq("status", f.status);

  // Membership through Identity's published predicate, not its tables.
  const [{ data: isMember }, { data: canManage }, { data: siteData, error: siteError }, { data: dayData, error: dayError }, { data: reviewData, error: reviewError }, { data: flagData, error: flagError }] = await Promise.all([
    supabase.rpc("is_org_member", { p_org_id: org }),
    // Reviewing days is a manager's job: a supervisor (who records on the phone) or an
    // accountant (who reads approved days through Wages) goes to their own home instead.
    supabase.rpc("can_manage_sites", { p_org_id: org }),
    supabase.from("site_directory").select("id, name, status").eq("org_id", org).order("name"),
    days,
    reviewExceptions,
    flagExceptions
  ]);
  if (isMember !== true || canManage !== true) redirect("/dashboard");

  const sites = rows(siteData, isSiteRow);
  const siteName = new Map(sites.map((s) => [s.id, s.name]));
  // A failed read must not look like an empty list.
  const readFailed = Boolean(siteError || dayError || reviewError || flagError);
  const dayRows = rows(dayData, isDayRow);
  const reviewRows = rows(reviewData, isExceptionRow);
  const flagRows = rows(flagData, isExceptionRow);
  const q = searchTerm(params.q);
  const list = sortRows(filterRows(buildRows(dayRows, [...reviewRows, ...flagRows]), f.status), siteName).filter((r) =>
    matchesText(q, siteName.get(r.siteId))
  );
  // Say which cap was hit, and that the oldest rows are the ones cut.
  const capped = [
    dayRows.length === DAY_LIMIT && t("att.cap.days", { n: DAY_LIMIT }),
    reviewRows.length === REVIEW_EXCEPTION_LIMIT && t("att.cap.review", { n: REVIEW_EXCEPTION_LIMIT }),
    flagRows.length === FLAG_EXCEPTION_LIMIT && t("att.cap.flags", { n: FLAG_EXCEPTION_LIMIT })
  ].filter((c): c is string => typeof c === "string");

  return (
    <main className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:py-10">
      <PageHead eyebrow={t("att.eyebrowRange", { from: dayLabel(f.from, lang), to: dayLabel(f.to, lang) })} title={t("att.title")} />
      {f.site && siteName.has(f.site) && <SiteTabs org={org} siteId={f.site} pathname="/attendance" />}

      <form method="get" className="at-filters">
        <input type="hidden" name="org" value={org} />
        <label className="au-field-row">
          <span className="ax-eyebrow">{t("common.site")}</span>
          <select name="site" defaultValue={f.site ?? ""} className={inputClass}>
            <option value="">{t("att.allSites")}</option>
            {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="au-field-row">
          <span className="ax-eyebrow">{t("common.show")}</span>
          <select name="status" defaultValue={f.status} className={inputClass}>
            <option value="needs_review">{t("att.show.needs_review")}</option>
            <option value="open">{t("att.show.open")}</option>
            <option value="rejected">{t("att.show.rejected")}</option>
            <option value="approved">{t("att.show.approved")}</option>
            <option value="all">{t("common.all")}</option>
          </select>
        </label>
        <label className="au-field-row">
          <span className="ax-eyebrow">{t("common.from")}</span>
          <input type="date" name="from" defaultValue={f.from} className={inputClass} />
        </label>
        <label className="au-field-row">
          <span className="ax-eyebrow">{t("common.to")}</span>
          <input type="date" name="to" defaultValue={f.to} className={inputClass} />
        </label>
        <label className="au-field-row">
          <span className="ax-eyebrow">{t("att.siteName")}</span>
          <input type="search" name="q" defaultValue={q} maxLength={40} className={inputClass} />
        </label>
        <button type="submit" className="ax-btn ax-btn-secondary">{t("att.filter")}</button>
      </form>
      <p className="ax-empty">{t("att.rangeNote")}</p>
      {readFailed && <Notice kind="error">{t("att.loadPartial")}</Notice>}

      <Card title={t("att.days")} id="at-days">
        <DataTable
          caption={t("att.captionDays")}
          rows={list}
          rowKey={(r) => r.key}
          minWidth={720}
          empty={readFailed ? t("att.empty.failed") : q ? t("att.empty.search") : t("att.empty.none")}
          columns={[
            {
              key: "site",
              label: t("common.site"),
              render: (r) =>
                r.dayId ? (
                  <Link href={`/attendance/${r.dayId}?org=${org}`} className="underline">{siteName.get(r.siteId) ?? t("common.site")}</Link>
                ) : (
                  siteName.get(r.siteId) ?? t("common.site")
                )
            },
            { key: "date", label: t("common.date"), render: (r) => dayLabel(r.date, lang) },
            { key: "day", label: t("att.col.dayStatus"), render: (r) => <StatusTag>{dayTag(r.dayStatus)}</StatusTag> },
            {
              key: "corrections",
              label: t("att.col.corrections"),
              numeric: true,
              render: (r) => (r.pendingCorrections > 0 ? <StatusTag tone="action">{t("att.waiting", { n: r.pendingCorrections })}</StatusTag> : "—")
            },
            {
              key: "flags",
              label: t("att.col.flags"),
              render: (r) => {
                const flags = r.flags.filter((flag) => flag !== "correction_pending");
                return flags.length === 0 ? "—" : (
                  <span className="ov-tags">
                    {flags.map((flag) => <StatusTag key={flag} tone="action">{flagLabel(lang, flag)}</StatusTag>)}
                  </span>
                );
              }
            }
          ]}
        />
      </Card>
      {capped.length > 0 && (
        <p className="ax-empty">
          {t("att.capped", { limits: capped.join(", ") })}
        </p>
      )}
    </main>
  );
}
