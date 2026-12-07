import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { parseReportFilters } from "@/lib/reports/filters";
import { sortReports } from "@/lib/reports/order";
import { UUID, isReportStatusRow, isSiteRow, rows } from "@/lib/reports/rows";
import { reportTag } from "@/lib/reports/screen";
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

const LIMIT = 200;

export async function generateMetadata() {
  return { title: tr(await getLang(), "rp.title") };
}

export default async function ReportsPage({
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
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(`/reports?org=${org}`)}`);

  const f = parseReportFilters(params, new Date());

  // Everything below runs as the signed-in user. RLS shows a supervisor only
  // their sites, never a draft, and nothing from another organisation.
  let query = supabase
    .from("daily_report_status")
    .select("id, site_id, report_date, author_id, status, headcount, serious_blocker, safety_incident, flagged, photo_count")
    .eq("org_id", org)
    .gte("report_date", f.from)
    .lte("report_date", f.to)
    .order("report_date", { ascending: false })
    .limit(LIMIT);
  if (f.site) query = query.eq("site_id", f.site);
  if (f.status !== "all") query = query.eq("status", f.status);
  if (f.flaggedOnly) query = query.eq("flagged", true);

  // Membership through Identity's published predicate, not its tables.
  const [{ data: isMember }, { data: canManage }, { data: siteData, error: siteError }, { data: reportData, error: reportError }] = await Promise.all([
    supabase.rpc("is_org_member", { p_org_id: org }),
    // A member who cannot manage sites here is a supervisor (an accountant has no Reports
    // tab): their home is this page, and capture is on the phone (DESIGN.md section 4).
    supabase.rpc("can_manage_sites", { p_org_id: org }),
    supabase.from("site_directory").select("id, name, status").eq("org_id", org).order("name"),
    query
  ]);
  if (isMember !== true) redirect("/dashboard");

  const sites = rows(siteData, isSiteRow);
  const siteName = new Map(sites.map((s) => [s.id, s.name]));
  const q = searchTerm(params.q);
  const reports = sortReports(rows(reportData, isReportStatusRow)).filter((r) => matchesText(q, siteName.get(r.site_id)));
  // A failed read must not look like an empty list.
  const readFailed = Boolean(siteError || reportError);

  type Report = (typeof reports)[number];

  return (
    <main className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:py-10">
      <PageHead eyebrow={t("att.eyebrowRange", { from: dayLabel(f.from, lang), to: dayLabel(f.to, lang) })} title={t("rp.title")} />
      {f.site && siteName.has(f.site) && <SiteTabs org={org} siteId={f.site} pathname="/reports" />}
      {readFailed && <Notice kind="error">{t("rp.loadFailed")}</Notice>}
      {canManage === false && (
        <Notice kind="info">{t("rp.supervisorNote")}</Notice>
      )}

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
          <span className="ax-eyebrow">{t("common.status")}</span>
          <select name="status" defaultValue={f.status} className={inputClass}>
            <option value="all">{t("common.all")}</option>
            <option value="submitted">{t("rp.status.submitted")}</option>
            <option value="rejected">{t("rp.status.rejected")}</option>
            <option value="reviewed">{t("rp.status.reviewed")}</option>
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
        <label>
          <input type="checkbox" name="flagged" value="1" defaultChecked={f.flaggedOnly} /> {t("rp.flaggedOnly")}
        </label>
        <button type="submit" className="ax-btn ax-btn-secondary">{t("att.filter")}</button>
      </form>
      <p className="ax-empty">{t("att.rangeNote")}</p>

      <Card title={t("rp.list")} id="rp-list">
        <DataTable<Report>
          caption={t("rp.title")}
          rows={reports}
          rowKey={(r) => r.id}
          minWidth={760}
          empty={readFailed ? t("rp.empty.failed") : q ? t("rp.empty.search") : t("rp.empty.none")}
          columns={[
            { key: "site", label: t("common.site"), render: (r) => <Link href={`/reports/${r.id}?org=${org}`} className="underline">{siteName.get(r.site_id) ?? t("common.site")}</Link> },
            { key: "date", label: t("common.date"), render: (r) => dayLabel(r.report_date, lang) },
            { key: "headcount", label: t("rp.col.headcount"), numeric: true, render: (r) => r.headcount ?? "—" },
            { key: "photos", label: t("rp.col.photos"), numeric: true, render: (r) => r.photo_count },
            {
              key: "status",
              label: t("common.status"),
              render: (r) => {
                const tag = reportTag(r.status);
                return (
                  <span className="ov-tags">
                    <StatusTag tone={tag.tone}>{tag.word}</StatusTag>
                    {r.serious_blocker && <StatusTag tone="attention">Serious blocker</StatusTag>}
                    {r.safety_incident && <StatusTag tone="attention">Safety incident</StatusTag>}
                  </span>
                );
              }
            }
          ]}
        />
      </Card>
      {reports.length === LIMIT && <p className="ax-empty">{t("rp.limit", { n: LIMIT })}</p>}
    </main>
  );
}
