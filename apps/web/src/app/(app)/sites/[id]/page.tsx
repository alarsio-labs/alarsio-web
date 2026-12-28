import Link from "next/link";
import { redirect } from "next/navigation";
import { UUID } from "@/lib/uuid";
import { istToday } from "@/lib/attendance/time";
import { siteMenu } from "@/lib/dashboard/links";
import { cashBalance, dprToday, presentToday, requestCount, usedToday, type Used } from "@/lib/sites/dashboard";
import { formatRupees } from "@/lib/advances/rows";
import { formatQty } from "@/lib/materials/stock";
import { WORK_COLUMNS } from "@/lib/work/rows";
import { t as tr, type Key, type Vars } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { ButtonLink } from "@/components/app/button";
import { Card } from "@/components/app/card";
import { DataTable } from "@/components/app/data-table";
import { Notice } from "@/components/app/notice";
import { PageHead } from "@/components/app/page-head";
import { StatCard } from "@/components/app/stat-card";
import { StatusTag } from "@/components/app/status-tag";
import { requireSiteManager } from "../guard";
import { SiteTabs } from "./site-tabs";

export const metadata = { title: "Site" };

const ROWS = 1000;

export default async function SiteDashboardPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const { supabase, org } = await requireSiteManager(query.org, (o) => `/sites/${id}?org=${o}`);
  const list = `/sites?org=${org}`;
  if (!UUID.test(id)) redirect(list);

  const today = istToday(new Date());

  // Published views only, as the signed-in user: RLS decides what each read returns.
  const [siteRes, ownerRes, seeRes, wagesRes, recordRes, switchRes, attendanceRes, usedRes, reportRes, workRes, lang] = await Promise.all([
    supabase.from("site_details").select("id, name, status, approval_status").eq("id", id).eq("org_id", org).maybeSingle(),
    supabase.rpc("is_org_owner", { p_org_id: org }),
    supabase.rpc("can_see_amounts", { p_org_id: org }),
    supabase.rpc("can_view_wages", { p_org_id: org }),
    supabase.rpc("can_record_on_site", { p_site_id: id }),
    supabase.rpc("module_enabled", { p_org_id: org, p_module: "material_requests" }),
    supabase.from("attendance_month_entries").select("status").eq("site_id", id).eq("work_date", today).limit(ROWS),
    supabase.from("material_used_days").select("material_id, name, unit, quantity").eq("site_id", id).eq("used_on", today).order("name").limit(ROWS),
    supabase.from("daily_report_status").select("status").eq("site_id", id).eq("report_date", today).limit(1),
    supabase.from("site_work_progress").select(WORK_COLUMNS).eq("site_id", id).eq("closed", false).lte("start_date", today).order("name").order("id").limit(ROWS),
    getLang()
  ]);
  if (siteRes.error) redirect(`${list}&error=generic`);
  const site = siteRes.data;
  if (!site) redirect(list);
  // An unapproved or archived site has no day to show: its page is the details (ADR-062).
  if (site.approval_status !== "approved" || site.status === "archived") redirect(`/sites/${id}/details?org=${org}`);

  const t = (key: Key, vars?: Vars) => tr(lang, key, vars);
  const isOwner = ownerRes.data === true;
  // The cash book's own rule: see amounts, and view wages or record on this site. A hidden user
  // reads no money rows, which would add up to zero, so nothing is read for them.
  const moneyCheckFailed = Boolean(seeRes.error || wagesRes.error || recordRes.error);
  const hidden = seeRes.data === false;
  const readsMoney = seeRes.data === true && (wagesRes.data === true || recordRes.data === true);
  const requestsOn = switchRes.data === true;

  const [cashRes, payRes, requestRes] = await Promise.all([
    readsMoney ? supabase.from("cash_book_totals").select("in_paise, out_paise, advances_paise").eq("org_id", org).eq("site_id", id).limit(ROWS) : null,
    readsMoney ? supabase.from("payment_request_status").select("id", { count: "exact", head: true }).eq("site_id", id).eq("status", "pending") : null,
    requestsOn ? supabase.from("material_request_counts").select("requests").eq("site_id", id).eq("status", "pending") : null
  ]);

  const present = presentToday(attendanceRes);
  const used = usedToday(usedRes);
  const dpr = dprToday(site, reportRes, workRes);
  const cash = cashRes ? cashBalance(cashRes) : null;
  const payments = payRes && !payRes.error ? (payRes.count ?? null) : null;
  const requests = requestRes ? requestCount(requestRes) : null;

  const failed =
    moneyCheckFailed ||
    Boolean(switchRes.error) ||
    present === null ||
    used === null ||
    dpr === null ||
    (readsMoney && (cash === null || payments === null)) ||
    (requestsOn && requests === null);

  const q = `org=${encodeURIComponent(org)}&site=${encodeURIComponent(id)}`;
  const links = siteMenu(isOwner ? "owner" : "project_manager", org, id, true, lang).filter((l) => l.id !== "site");

  return (
    <main className="mx-auto grid max-w-3xl gap-6 px-4 py-8 sm:py-10">
      <div>
        <Link href={list} className="app-back">← {t("link.sites")}</Link>
        <PageHead eyebrow={t("common.site")} title={site.name ?? ""} />
      </div>
      <SiteTabs org={org} siteId={id} current="dashboard" lang={lang} />
      {failed && <Notice kind="error">{t("common.loadFailed")}</Notice>}
      <Link href={`/attendance/mark?${q}`} className="ax-btn justify-self-start">{t("att.mk.title")}</Link>

      <div className="grid grid-cols-2 gap-3">
        <StatCard
          label={t("site.dash.present")}
          value={present === null ? "—" : present.marked === 0 ? t("site.dash.notMarked") : present.present}
          foot={present && present.marked > 0 ? t("site.dash.ofMarked", { n: present.marked }) : undefined}
          href={`/attendance?${q}`}
        />
        <StatCard label={t("site.dash.dpr")} value={dpr ? t(`site.dpr.${dpr.state}`) : "—"} href={`/reports?${q}`} />
        {(readsMoney || hidden || moneyCheckFailed) && (
          <StatCard
            label={t("site.dash.cash")}
            value={hidden ? t("money.hidden") : cash === null ? "—" : formatRupees(cash)}
            href={readsMoney ? `/cash?${q}` : undefined}
          />
        )}
        {readsMoney && (
          <StatCard label={t("site.dash.payments")} value={payments ?? "—"} alertAbove0 href={isOwner ? `/payments?org=${encodeURIComponent(org)}` : undefined} />
        )}
        {requestsOn && <StatCard label={t("site.dash.requests")} value={requests ?? "—"} alertAbove0 href={`/materials?${q}`} />}
      </div>

      <Card title={t("site.dash.used")} id="sd-used">
        {used === null ? (
          <Notice kind="error">{t("common.loadFailed")}</Notice>
        ) : (
          <DataTable<Used>
            lang={lang}
            caption={t("site.dash.used")}
            rows={used}
            rowKey={(r) => r.material_id}
            minWidth={280}
            empty={t("site.dash.used.none")}
            columns={[
              { key: "name", label: t("site.dash.material"), render: (r) => r.name },
              { key: "quantity", label: t("site.dash.quantity"), numeric: true, render: (r) => `${formatQty(r.quantity)} ${r.unit}` }
            ]}
          />
        )}
      </Card>

      <Card title={t("ov.work")} id="sd-work">
        {dpr === null ? (
          <Notice kind="error">{t("common.loadFailed")}</Notice>
        ) : dpr.items.length === 0 ? (
          <p>{t("site.dash.work.none")}</p>
        ) : (
          <ul className="ov-alerts">
            {dpr.items.map((i) => (
              <li key={i.id} className={`ov-alert ${i.behind ? "ov-alert-warn" : "ov-alert-ok"}`}>
                <span className="ov-alert-text">
                  <span className="ov-alert-title">{t("ov.work.line", { name: i.name, percent: i.percent })}</span>
                </span>
                {i.behind && <StatusTag tone="attention">{t("work.behind")}</StatusTag>}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <nav className="flex flex-wrap gap-3" aria-label={t("common.site")}>
        {links.map((l) => (
          <ButtonLink key={l.id} href={l.path} variant="secondary">{l.label}</ButtonLink>
        ))}
      </nav>
    </main>
  );
}
