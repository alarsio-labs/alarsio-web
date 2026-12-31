import { PendingButton } from "@/components/app/pending-button";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";
import { siteFilter } from "@/lib/sites/filter";
import { messageFor } from "@/lib/messages";
import { Field, buttonClass, inputClass } from "@/components/form";
import { readPeriods, type Period } from "@/lib/wages/read";
import { dayLabel } from "@/lib/app/dates";
import { todayInIndia } from "@/lib/dates";
import { isSiteRow, rows } from "@/lib/reports/rows";
import { t as tr } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { Card } from "@/components/app/card";
import { DataTable } from "@/components/app/data-table";
import { ExportBar } from "@/components/app/export-bar";
import { FilterBar } from "@/components/app/filter-bar";
import { ListPage } from "@/components/app/list-page";
import { Notice } from "@/components/app/notice";
import { ActionLink } from "@/components/app/row-actions";
import { StatusTag } from "@/components/app/status-tag";
import { hrefWith, readFilters, readPage, readSort, sortRows } from "@/lib/list/state";
import { filterPeriods, periodSortValues, PERIOD_SORTS } from "@/lib/wages/list";
import { createPeriod } from "./actions";

export async function generateMetadata() {
  return { title: tr(await getLang(), "link.wages") };
}

export default async function WagesPage({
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
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(`/wages?org=${org}`)}`);

  // can_view_wages (owner, accountant) is the predicate every wage table uses. RLS
  // filters every read either way; this only keeps other roles off the page.
  const siteId = siteFilter(params.site);
  const [{ data: orgRow }, { data: canView }, { data: canSee }, periods, { data: siteData }, ledger] = await Promise.all([
    supabase.from("organizations").select("name").eq("id", org).maybeSingle(),
    supabase.rpc("can_view_wages", { p_org_id: org }),
    supabase.rpc("can_see_amounts", { p_org_id: org }),
    readPeriods(supabase, org),
    // RLS cuts site_directory to the sites the caller can see.
    supabase.from("site_directory").select("id, name, status").eq("org_id", org).order("name"),
    // Fails until the contractor ledger migration is on the database, which hides the link.
    supabase.from("contractor_payments").select("id").eq("org_id", org).limit(1)
  ]);
  if (!orgRow || canView !== true) redirect("/dashboard");
  const sites = rows(siteData, isSiteRow);
  const siteRow = sites.find((s) => s.id === siteId);
  if (siteId && !siteRow) redirect(`/wages?org=${org}`);
  const siteQs = siteId ? `&site=${siteId}` : "";
  const error = messageFor(params.error);
  const filters = readFilters(params);
  const sort = readSort(params, PERIOD_SORTS, { key: "range", dir: "desc" });
  const range = (p: Period) => t("wg.range", { from: dayLabel(p.start_date, lang), to: dayLabel(p.end_date, lang) });
  const status = (p: Period) => (p.status === "locked" ? t("wg.locked") : t("wg.draft"));
  const shown = sortRows(filterPeriods(periods, filters, (p) => `${range(p)} ${status(p)}`), sort, periodSortValues);
  const href = (changes: Record<string, string | null>) => hrefWith("/wages", params, changes);
  const periodHref = (p: Period) => `/wages/${p.id}?org=${org}${siteQs}`;
  const sorted: Record<string, string> = params.sort ? { sort: sort.key, dir: sort.dir } : {};
  const filtered = Boolean(filters.from || filters.to || filters.q);

  return (
    <ListPage
      eyebrow={siteRow ? `${orgRow.name} · ${siteRow.name}` : orgRow.name}
      title={t("wg.title")}
      add={{ href: "#wg-new", label: t("wg.newPeriod") }}
      summary={[
        { label: t("wg.draft"), value: String(shown.filter((p) => p.status === "draft").length) },
        { label: t("wg.locked"), value: String(shown.filter((p) => p.status === "locked").length) }
      ]}
      notices={
        <>
          {siteId && (
            <p className="ax-empty ax-noprint">
              {t("wg.openPeriod", { site: siteRow?.name ?? "" })}{" "}
              <Link href={`/wages?org=${org}`} className="underline">{t("wg.showAllSites")}</Link>
            </p>
          )}
          <Notice kind="info">{t("wg.approvedOnly")}</Notice>
          {!ledger.error && (
            <p className="ax-noprint">
              <Link href={`/wages/contractors?org=${org}`} className="underline">{t("cl.title")}</Link>
            </p>
          )}
          {canSee !== true && <Notice kind="info">{t("money.hidden")}</Notice>}
          {error && <Notice kind="error">{error}</Notice>}
        </>
      }
      filters={
        <FilterBar
          lang={lang}
          hidden={{ org, ...sorted }}
          values={filters}
          dates
          search={t("list.search")}
          selects={[{ name: "site", label: t("common.site"), allLabel: t("common.all"), options: sites, value: siteId ?? "" }]}
          clearHref={`/wages?org=${org}`}
        />
      }
      exports={<ExportBar excelHref={hrefWith("/wages/export", params)} />}
    >
      <Card title={t("wg.periods")} id="wg-periods">
        <DataTable<Period>
          lang={lang}
          caption={t("wg.captionPeriods")}
          rows={shown}
          rowKey={(p) => p.id}
          minWidth={560}
          empty={filtered ? t("list.noMatch") : t("wg.empty.periods")}
          sort={{ ...sort, href: (key, dir) => href({ sort: key, dir, page: null }) }}
          paging={{ page: readPage(params), href: (page) => href({ page: String(page) }) }}
          columns={[
            { key: "range", label: t("wg.col.period"), sortable: true, render: (p) => <Link href={periodHref(p)} className="underline">{range(p)}</Link> },
            { key: "type", label: t("wg.col.length"), sortable: true, render: (p) => (p.period_type === "month" ? t("wg.len.month") : t("wg.len.week")) },
            // Locked is settled (ink); a draft is still being worked on (muted).
            { key: "status", label: t("common.status"), sortable: true, render: (p) => <StatusTag tone={p.status === "locked" ? "ink" : "muted"}>{status(p)}</StatusTag> },
            { key: "view", label: t("list.actions"), noPrint: true, render: (p) => <ActionLink icon="view" label={t("list.view")} href={periodHref(p)} /> }
          ]}
        />
      </Card>

      <div className="ov-columns ax-noprint">
        <Card title={t("wg.newPeriod")} id="wg-new">
          <form action={createPeriod} className="space-y-4">
            <input type="hidden" name="org_id" value={org} />
            <Field label={t("wg.col.period")}>
              <select name="period_type" required className={inputClass} defaultValue="week">
                <option value="week">{t("wg.opt.week")}</option>
                <option value="month">{t("wg.opt.month")}</option>
              </select>
            </Field>
            <Field label={t("wg.startDate")}>
              <input name="start_date" type="date" required className={inputClass} />
            </Field>
            <PendingButton className={buttonClass}>{t("wg.createPeriod")}</PendingButton>
          </form>
        </Card>

        <Card title={t("wg.register")} id="wg-register">
          {sites.length === 0 ? (
            <p className="ax-empty">{t("wg.register.noSite")}</p>
          ) : (
            <form action="/attendance/register" method="get" className="space-y-4">
              <input type="hidden" name="org" value={org} />
              <Field label={t("common.site")}>
                <select name="site" required className={inputClass} defaultValue={siteRow?.id}>
                  {sites.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </Field>
              <Field label={t("wg.register.month")}>
                <input name="month" type="month" required className={inputClass} defaultValue={todayInIndia().slice(0, 7)} />
              </Field>
              <button type="submit" className={buttonClass}>{t("wg.xlsx")}</button>
            </form>
          )}
        </Card>
      </div>
    </ListPage>
  );
}
