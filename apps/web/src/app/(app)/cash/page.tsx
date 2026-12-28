import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";
import { siteFilter } from "@/lib/sites/filter";
import { Card } from "@/components/app/card";
import { DataTable } from "@/components/app/data-table";
import { ExportBar } from "@/components/app/export-bar";
import { FilterBar } from "@/components/app/filter-bar";
import { ListPage } from "@/components/app/list-page";
import { Notice } from "@/components/app/notice";
import { SourceTag } from "@/components/app/source-tag";
import { StatusTag } from "@/components/app/status-tag";
import { SummaryBar } from "@/components/app/summary-bar";
import { isSiteRow, rows } from "@/lib/reports/rows";
import { formatDay } from "@/lib/dates";
import { headText } from "@/lib/cash/expense";
import { messageFor } from "@/lib/messages";
import { modulesOn } from "@/lib/modules";
import { Button } from "@/components/app/button";
import { cancelExpense } from "./actions";
import { ExpenseForm } from "./expense-form";
import { formatRupees } from "@/lib/advances/rows";
import { readCashStatement, readRecordPhotos } from "@/lib/cash/list";
import { CASH_SORTS, cashSortValues, cashTypeKey } from "@/lib/cash/view";
import { CASH_TYPES, isCashType, statementTotals, totalsByType, type StatementRow } from "@/lib/cash/statement";
import { t as tr, type Key, type Vars } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { readNames } from "@/lib/list/names";
import { hrefWith, readFilters, readPage, readSort, sortRows } from "@/lib/list/state";

export const metadata = { title: "Cash" };

export default async function CashPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const org = params.org;
  if (typeof org !== "string" || !UUID.test(org)) redirect("/dashboard");
  const siteParam = siteFilter(params.site);
  const filters = readFilters(params);
  const type = isCashType(params.type) ? params.type : "";
  const sort = readSort(params, CASH_SORTS, { key: "date", dir: "desc" });
  const lang = await getLang();
  const t = (key: Key, vars?: Vars) => tr(lang, key, vars);

  const supabase = await supabaseServer();
  const {
    data: { user }
  } = await getAuthUser();
  if (!user) {
    const next = `/cash?org=${org}${siteParam ? `&site=${siteParam}` : ""}`;
    redirect(`/sign-in?next=${encodeURIComponent(next)}`);
  }

  // RLS decides who sees what; these checks only send everyone else away.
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
  if (siteParam && (!site || (canViewWages !== true && canRecord !== true))) redirect(`/cash?org=${org}`);

  if (!site) {
    return (
      <ListPage eyebrow={orgRow.name} title={t("link.cash")}>
        <Card title={t("link.sites")} id="cash-sites">
          <DataTable
            lang={lang}
            caption={t("link.sites")}
            rows={sites}
            rowKey={(s) => s.id}
            minWidth={360}
            empty="No sites yet."
            columns={[
              { key: "name", label: t("common.site"), render: (s) => <Link href={`/cash?org=${org}&site=${s.id}`} className="underline">{s.name}</Link> },
              { key: "status", label: t("common.status"), render: (s) => <StatusTag tone={s.status === "active" || s.status === "completed" ? "ink" : "muted"}>{s.status}</StatusTag> }
            ]}
          />
        </Card>
      </ListPage>
    );
  }

  const back = { href: `/cash?org=${org}`, label: t("cash.allSites") };
  const eyebrow = `${t("link.cash")} · ${orgRow.name}`;
  // A hidden user reads no money rows, and an empty statement would read as no money spent.
  if (canSee !== true) {
    return (
      <ListPage back={back} eyebrow={eyebrow} title={site.name} notices={<Notice kind="info">{t("money.hidden")}</Notice>}>
        {null}
      </ListPage>
    );
  }

  const statement = await readCashStatement(supabase, org, site.id, filters, type);
  const shown = sortRows(statement.rows, sort, cashSortValues(lang));
  const photoKey = (r: StatementRow) => statement.requestOf.get(r.entryId) ?? r.entryId;
  const [switches, headRead] = await Promise.all([
    supabase.from("org_modules").select("module, enabled").eq("org_id", org),
    supabase.from("expense_heads").select("name").eq("org_id", org).order("name")
  ]);
  const expenses = modulesOn(switches.data ?? []).has("other_expenses");
  const actionError = messageFor(params.error);
  const [names, photos] = await Promise.all([
    readNames(supabase, org, shown.map((r) => r.recordedBy)),
    readRecordPhotos(supabase, site.id, shown.map(photoKey))
  ]);
  const totals = statementTotals(shown);
  const href = (changes: Record<string, string | null>) => hrefWith("/cash", params, changes);
  const sorted: Record<string, string> = params.sort ? { sort: sort.key, dir: sort.dir } : {};
  const money = (paise: number) => (paise === 0 ? "" : formatRupees(paise));

  return (
    <ListPage
      back={back}
      eyebrow={eyebrow}
      title={site.name}
      summary={[
        // Part of the list would give a wrong total, so a cut-off list shows the balance only.
        ...(statement.capped
          ? []
          : [
              { label: t("cash.credit"), value: formatRupees(totals.credit) },
              { label: t("cash.debit"), value: formatRupees(totals.debit) }
            ]),
        { label: t("cash.balance"), value: formatRupees(statement.balance) }
      ]}
      notices={
        <>
          {actionError && <Notice kind="error">{actionError}</Notice>}
          {statement.failed && <Notice kind="error">{t("common.loadFailed")}</Notice>}
          {statement.capped && <Notice kind="info">{t("cash.capped")}</Notice>}
          {photos.failed && <Notice kind="error">{t("cash.photosFailed")}</Notice>}
        </>
      }
      filters={
        <FilterBar
          lang={lang}
          hidden={{ org, ...sorted }}
          values={filters}
          dates
          selects={[
            { name: "site", label: t("common.site"), options: sites, value: site.id },
            {
              name: "type",
              label: t("cash.type"),
              allLabel: t("common.all"),
              options: CASH_TYPES.map((id) => ({ id, name: t(cashTypeKey(id)) })),
              value: type
            }
          ]}
          clearHref={`/cash?org=${org}&site=${site.id}`}
        />
      }
      exports={<ExportBar excelHref={statement.capped ? undefined : hrefWith("/cash/export", params)} />}
    >
      {expenses && (canViewWages === true || canRecord === true) && (
        <ExpenseForm lang={lang} org={org} siteId={site.id} heads={(headRead.data ?? []).map((h) => h.name as string)} office={canViewWages === true} />
      )}
      {!statement.capped && shown.length > 0 && (
        <Card title={t("cash.byType")} id="cash-types">
          <SummaryBar items={totalsByType(shown).map((s) => ({ label: t(cashTypeKey(s.type)), value: formatRupees(s.amount) }))} />
        </Card>
      )}
      <Card title={`${t("cash.title")} (${shown.length})`} id="cash-list">
        <DataTable<StatementRow>
          lang={lang}
          caption={t("cash.title")}
          rows={shown}
          rowKey={(r) => r.id}
          minWidth={980}
          empty={filters.from || filters.to || type ? t("list.noMatch") : t("cash.empty")}
          sort={{ ...sort, href: (key, dir) => href({ sort: key, dir, page: null }) }}
          paging={{ page: readPage(params), href: (page) => href({ page: String(page) }) }}
          columns={[
            { key: "date", label: t("common.date"), sortable: true, render: (r) => formatDay(r.date, lang) },
            { key: "type", label: t("cash.type"), sortable: true, render: (r) => (r.head ? headText(lang, r.head) : t(cashTypeKey(r.type))) },
            {
              key: "name",
              label: t("cash.name"),
              sortable: true,
              render: (r) => r.name || (r.each ? `${r.each.quantity} × ${formatRupees(r.each.ratePaise)}` : "")
            },
            { key: "note", label: t("list.note"), render: (r) => r.note },
            { key: "source", label: t("cash.paidBy"), render: (r) => <SourceTag source={r.source} lang={lang} /> },
            { key: "credit", label: t("cash.credit"), numeric: true, render: (r) => money(r.credit) },
            { key: "debit", label: t("cash.debit"), numeric: true, render: (r) => money(r.debit) },
            { key: "by", label: t("list.enteredBy"), render: (r) => names.get(r.recordedBy) ?? "—" },
            {
              key: "photos",
              label: t("cash.photos"),
              noPrint: true,
              render: (r) =>
                (photos.links.get(photoKey(r)) ?? []).map((url, i) => (
                  <a key={url} href={url} target="_blank" rel="noreferrer" className="mr-2 underline">
                    {t("cash.photo", { n: i + 1 })}
                  </a>
                ))
            },
            {
              key: "state",
              label: t("list.state"),
              render: (r) =>
                r.cancellation ? (
                  <StatusTag tone="muted">{t("list.cancellation")}</StatusTag>
                ) : r.cancelled ? (
                  <StatusTag tone="muted">{t("list.cancelled")}</StatusTag>
                ) : r.head && r.source === "office" && canViewWages === true ? (
                  <form action={cancelExpense}>
                    <input type="hidden" name="org_id" value={org} />
                    <input type="hidden" name="site_id" value={site.id} />
                    <input type="hidden" name="entry_id" value={r.id} />
                    <input type="hidden" name="reversal_id" value={crypto.randomUUID()} />
                    <Button type="submit" variant="secondary">{t("expense.cancel")}</Button>
                  </form>
                ) : null
            }
          ]}
        />
      </Card>
    </ListPage>
  );
}
