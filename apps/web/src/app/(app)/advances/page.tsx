import { PendingButton } from "@/components/app/pending-button";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";
import { messageFor } from "@/lib/messages";
import { siteFilter } from "@/lib/sites/filter";
import { buttonClass, inputClass } from "@/components/form";
import { Card } from "@/components/app/card";
import { DataTable } from "@/components/app/data-table";
import { ExportBar } from "@/components/app/export-bar";
import { FilterBar } from "@/components/app/filter-bar";
import { ListPage } from "@/components/app/list-page";
import { Notice } from "@/components/app/notice";
import { ActionButton } from "@/components/app/row-actions";
import { StatusTag } from "@/components/app/status-tag";
import { isSiteRow, rows } from "@/lib/reports/rows";
import { formatDay, todayInIndia } from "@/lib/dates";
import { formatRupees, toTotalRow, type TotalRow } from "@/lib/advances/rows";
import {
  ADVANCE_LIMIT,
  ADVANCE_SORTS,
  advanceSortValues,
  readAdvanceList,
  signedPaise,
  type ListAdvance
} from "@/lib/advances/list";
import { t as tr } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { readNames } from "@/lib/list/names";
import { hrefWith, readFilters, readPage, readSort, sortRows } from "@/lib/list/state";
import { cancelAdvance, recordAdvance } from "./actions";

export const metadata = { title: "Advances" };

export default async function AdvancesPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const org = params.org;
  if (typeof org !== "string" || !UUID.test(org)) redirect("/dashboard");
  const siteParam = siteFilter(params.site);
  const filters = readFilters(params);
  const sort = readSort(params, ADVANCE_SORTS, { key: "date", dir: "desc" });
  const lang = await getLang();
  const t = (key: Parameters<typeof tr>[1]) => tr(lang, key);

  const supabase = await supabaseServer();
  const {
    data: { user }
  } = await getAuthUser();
  if (!user) {
    const next = `/advances?org=${org}${siteParam ? `&site=${siteParam}` : ""}`;
    redirect(`/sign-in?next=${encodeURIComponent(next)}`);
  }

  // RLS decides who sees what; these checks only send everyone else away.
  const month = `${todayInIndia().slice(0, 7)}-01`;
  const [{ data: orgRow }, { data: siteData }, { data: canViewWages }, { data: canSee }, { data: canRecord }] = await Promise.all([
    supabase.from("organizations").select("name").eq("id", org).maybeSingle(),
    supabase.from("site_directory").select("id, name, status").eq("org_id", org).order("name"),
    supabase.rpc("can_view_wages", { p_org_id: org }),
    supabase.rpc("can_see_amounts", { p_org_id: org }),
    siteParam ? supabase.rpc("can_record_on_site", { p_site_id: siteParam }) : Promise.resolve({ data: false })
  ]);
  if (!orgRow) redirect("/dashboard");

  const sites = rows(siteData, isSiteRow);
  const site = siteParam ? sites.find((s) => s.id === siteParam) : undefined;
  if (siteParam && (!site || (canViewWages !== true && canRecord !== true))) redirect(`/advances?org=${org}`);

  if (!site) {
    return (
      <ListPage eyebrow={orgRow.name} title="Advances">
        <Card title="Sites" id="ad-sites">
          <DataTable
            caption="Sites"
            rows={sites}
            rowKey={(s) => s.id}
            minWidth={360}
            empty="No sites yet."
            columns={[
              { key: "name", label: "Site", render: (s) => <Link href={`/advances?org=${org}&site=${s.id}`} className="underline">{s.name}</Link> },
              { key: "status", label: "Status", render: (s) => <StatusTag tone={s.status === "active" || s.status === "completed" ? "ink" : "muted"}>{s.status}</StatusTag> }
            ]}
          />
        </Card>
      </ListPage>
    );
  }

  const [list, { data: totalData }] = await Promise.all([
    readAdvanceList(supabase, org, site.id, filters),
    supabase.from("worker_advance_totals").select("worker_id, total_paise").eq("org_id", org).eq("month", month)
  ]);
  const totalRows: unknown[] = totalData ?? [];
  const totals = totalRows.map(toTotalRow).filter((t): t is TotalRow => t !== null);
  const { workerName, cancelled } = list;
  // Only workers still on the site can be given a new advance.
  const current = list.roster.filter((r) => r.unassigned_at === null);
  const monthTotals = totals.filter((t) => workerName.has(t.worker_id) && t.total_paise !== 0);
  const shown = sortRows(list.advances, sort, advanceSortValues(workerName));
  const names = canSee === true ? await readNames(supabase, org, shown.map((a) => a.recorded_by)) : new Map<string, string>();
  const error = messageFor(params.error);
  const saved = params.saved === "1";
  const today = todayInIndia();
  const href = (changes: Record<string, string | null>) => hrefWith("/advances", params, changes);
  const filtered = Boolean(filters.from || filters.to || filters.person || filters.q);
  const sorted: Record<string, string> = params.sort ? { sort: sort.key, dir: sort.dir } : {};

  return (
    <ListPage
      back={{ href: `/advances?org=${org}`, label: "All sites" }}
      eyebrow={`Advances · ${orgRow.name}`}
      title={site.name}
      add={{ href: "#ad-add", label: t("list.addAdvance") }}
      summary={
        canSee === true
          ? [
              { label: t("list.shownTotal"), value: formatRupees(shown.reduce((sum, a) => sum + signedPaise(a), 0)) },
              { label: t("list.entries"), value: String(shown.length) }
            ]
          : undefined
      }
      notices={
        <>
          {error && <Notice kind="error">{error}</Notice>}
          {saved && !error && <Notice kind="info">Saved.</Notice>}
          {list.failed && <Notice kind="error">{t("common.loadFailed")}</Notice>}
          {(list.dropped > 0 || totals.length < totalRows.length) && (
            <Notice kind="error">Some rows could not be shown. Reload, and tell the team if this stays.</Notice>
          )}
          {canSee !== true && <Notice kind="info">{t("money.hidden")}</Notice>}
        </>
      }
      filters={
        <FilterBar
          lang={lang}
          hidden={{ org, ...sorted }}
          values={filters}
          dates
          search={t("list.search")}
          selects={[
            { name: "site", label: t("common.site"), options: sites, value: site.id },
            {
              name: "person",
              label: t("common.worker"),
              allLabel: t("common.all"),
              options: list.roster.map((r) => ({ id: r.worker_id, name: r.name })),
              value: filters.person
            }
          ]}
          clearHref={`/advances?org=${org}&site=${site.id}`}
        />
      }
      exports={canSee === true && <ExportBar excelHref={hrefWith("/advances/export", params)} />}
    >
      {canSee === true && (
        <Card title={`Advances (${shown.length})`} id="ad-list">
          <p className="ax-empty mb-3 ax-noprint">
            An advance is never edited or deleted. To fix a mistake, cancel it and record it again.
          </p>
          <DataTable<ListAdvance>
            lang={lang}
            caption="Advances at this site"
            rows={shown}
            rowKey={(a) => a.id}
            minWidth={820}
            empty={filtered ? t("list.noMatch") : "No advances at this site yet."}
            sort={{ ...sort, href: (key, dir) => href({ sort: key, dir, page: null }) }}
            paging={{ page: readPage(params), href: (page) => href({ page: String(page) }) }}
            columns={[
              { key: "date", label: t("list.paidOn"), sortable: true, render: (a) => formatDay(a.paid_on, lang) },
              { key: "worker", label: t("common.worker"), sortable: true, render: (a) => workerName.get(a.worker_id) ?? "Worker" },
              { key: "amount", label: t("list.amount"), numeric: true, sortable: true, render: (a) => formatRupees(signedPaise(a)) },
              { key: "note", label: t("list.note"), render: (a) => a.note ?? "" },
              { key: "by", label: t("list.enteredBy"), render: (a) => names.get(a.recorded_by ?? "") ?? "—" },
              {
                key: "state",
                label: t("list.state"),
                render: (a) =>
                  a.reverses_id ? <StatusTag tone="muted">{t("list.cancellation")}</StatusTag> : cancelled.has(a.id) ? <StatusTag tone="muted">{t("list.cancelled")}</StatusTag> : null
              },
              {
                key: "cancel",
                label: t("list.actions"),
                noPrint: true,
                render: (a) =>
                  a.reverses_id || cancelled.has(a.id) ? null : (
                    <form action={cancelAdvance}>
                      <input type="hidden" name="org_id" value={org} />
                      <input type="hidden" name="site_id" value={site.id} />
                      <input type="hidden" name="advance_id" value={a.id} />
                      <input type="hidden" name="reversal_id" value={crypto.randomUUID()} />
                      <ActionButton icon="undo" label={t("list.cancelAdvance")} />
                    </form>
                  )
              }
            ]}
          />
          {list.capped && <p className="mt-2 ax-empty">Showing the latest {ADVANCE_LIMIT} advances.</p>}
        </Card>
      )}

      <div className="ax-noprint">
        <Card title="Record an advance" id="ad-add">
          {current.length === 0 ? (
            <p className="ax-empty">No workers are on this site yet.</p>
          ) : (
            <form action={recordAdvance} className="grid max-w-md gap-3">
              <input type="hidden" name="org_id" value={org} />
              <input type="hidden" name="site_id" value={site.id} />
              {/* One id per form: sending it twice records one advance, not two. */}
              <input type="hidden" name="advance_id" value={crypto.randomUUID()} />
              <label className="au-field-row">
                <span className="ax-eyebrow">Worker</span>
                <select name="worker_id" required defaultValue="" className={inputClass}>
                  <option value="" disabled>Choose a worker</option>
                  {current.map((w) => <option key={w.worker_id} value={w.worker_id}>{w.name}</option>)}
                </select>
              </label>
              <label className="au-field-row">
                <span className="ax-eyebrow">Amount (₹)</span>
                <input name="amount" required inputMode="decimal" placeholder="500" className={inputClass} />
              </label>
              <label className="au-field-row">
                <span className="ax-eyebrow">Paid on</span>
                <input name="paid_on" type="date" required defaultValue={today} max={today} className={inputClass} />
              </label>
              <label className="au-field-row">
                <span className="ax-eyebrow">Note (optional)</span>
                <input name="note" maxLength={500} className={inputClass} />
              </label>
              <PendingButton className={buttonClass}>Record advance</PendingButton>
            </form>
          )}
        </Card>
      </div>

      {canSee === true && (
        <Card title="This month, all sites" id="ad-totals">
          <DataTable<TotalRow>
            caption="Advances paid this month, by worker, at all sites"
            rows={monthTotals}
            rowKey={(t) => t.worker_id}
            minWidth={320}
            empty="No advances this month."
            columns={[
              { key: "worker", label: "Worker", render: (t) => workerName.get(t.worker_id) ?? "Worker" },
              { key: "total", label: "Total", numeric: true, render: (t) => formatRupees(t.total_paise) }
            ]}
          />
        </Card>
      )}
    </ListPage>
  );
}
