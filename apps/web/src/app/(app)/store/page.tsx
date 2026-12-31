import { PendingButton } from "@/components/app/pending-button";
import type { Metadata } from "next";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { buttonClass, inputClass } from "@/components/form";
import { Card } from "@/components/app/card";
import { DataTable } from "@/components/app/data-table";
import { Notice } from "@/components/app/notice";
import { PageHead } from "@/components/app/page-head";
import { StatusTag } from "@/components/app/status-tag";
import { istToday } from "@/lib/attendance/time";
import { t as tr, type Key, type Vars } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { messageFor } from "@/lib/messages";
import { isSiteRow, rows } from "@/lib/reports/rows";
import { siteFilter } from "@/lib/sites/filter";
import { isOverdue, OUT_SELECT, sortOut, STOCK_SELECT, type OutRow, type StockRow } from "@/lib/store/store";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";
import { changeStock, createItem, updateItem } from "./actions";

const LIMIT = 500;

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await getLang(), "link.store") };
}

// Each site's tools and machinery, and what is out with whom (ADR-092, #479). Owners and project
// managers only; RLS keeps a project manager to their sites.
export default async function StorePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const org = typeof params.org === "string" && UUID.test(params.org) ? params.org : null;
  if (!org) redirect("/dashboard");
  const siteParam = siteFilter(params.site);

  const {
    data: { user }
  } = await getAuthUser();
  if (!user) redirect("/sign-in");

  const lang = await getLang();
  const t = (key: Key, vars?: Vars) => tr(lang, key, vars);
  const supabase = await supabaseServer();
  let stockQuery = supabase.from("store_stock").select(STOCK_SELECT).eq("org_id", org).order("name").limit(LIMIT);
  let outQuery = supabase.from("store_out").select(OUT_SELECT).eq("org_id", org).order("issued_on").limit(LIMIT);
  if (siteParam) {
    stockQuery = stockQuery.eq("site_id", siteParam);
    outQuery = outQuery.eq("site_id", siteParam);
  }
  const [{ data: orgRow }, { data: canManage }, { data: on }, { data: siteData }, { data: stockData }, { data: outData }, { data: canReview }] = await Promise.all([
    supabase.from("organizations").select("name").eq("id", org).maybeSingle(),
    supabase.rpc("can_manage_sites", { p_org_id: org }),
    supabase.rpc("module_enabled", { p_org_id: org, p_module: "store" }),
    supabase.from("site_directory").select("id, name, status").eq("org_id", org).order("name"),
    stockQuery,
    outQuery,
    siteParam ? supabase.rpc("can_review_site", { p_site_id: siteParam }) : Promise.resolve({ data: false })
  ]);
  if (!orgRow || canManage !== true || on !== true) redirect("/dashboard");

  const sites = rows(siteData, isSiteRow);
  const siteName = new Map(sites.map((s) => [s.id, s.name]));
  const site = siteParam ? sites.find((s) => s.id === siteParam) : undefined;
  if (siteParam && !site) redirect(`/store?org=${org}`);

  const today = istToday(new Date());
  const stock = (stockData ?? []) as StockRow[];
  const out = sortOut((outData ?? []) as OutRow[], today);
  const error = messageFor(params.error);
  const hidden = (item?: string) => (
    <>
      <input type="hidden" name="org_id" value={org} />
      <input type="hidden" name="site_id" value={site?.id} />
      {item && <input type="hidden" name="item_id" value={item} />}
    </>
  );
  const siteColumn = <Row extends { site_id: string }>() =>
    site ? [] : [{ key: "site", label: t("common.site"), render: (r: Row) => <Link href={`/store?org=${org}&site=${r.site_id}`} className="underline">{siteName.get(r.site_id) ?? t("common.site")}</Link> }];

  return (
    <main className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:py-10">
      <div>
        {site && <Link href={`/store?org=${org}`} className="app-back">← {t("att.allSites")}</Link>}
        <PageHead eyebrow={orgRow.name} title={site ? site.name : t("link.store")} />
      </div>

      {error && <Notice kind="error">{error}</Notice>}
      {params.saved === "1" && !error && <Notice kind="info">{t("form.saved")}</Notice>}

      <Card title={t("st.out")} id="st-out">
        <DataTable<OutRow>
          caption={t("st.out")}
          rows={out}
          rowKey={(r) => r.issue_id}
          minWidth={560}
          empty={t("st.out.empty")}
          alertRow={(r) => isOverdue(r, today)}
          columns={[
            { key: "holder", label: t("st.col.holder"), render: (r) => r.holder_name },
            { key: "item", label: t("st.col.item"), render: (r) => r.item_name },
            { key: "qty", label: t("st.col.out"), numeric: true, render: (r) => r.out_quantity },
            ...siteColumn<OutRow>(),
            { key: "issued", label: t("st.col.issued"), render: (r) => r.issued_on },
            {
              key: "due",
              label: t("st.col.due"),
              render: (r) => (
                <span className="ov-tags">
                  {r.due_on ?? ""}
                  {isOverdue(r, today) && <StatusTag tone="action">{t("st.overdue")}</StatusTag>}
                </span>
              )
            }
          ]}
        />
      </Card>

      <Card title={t("st.items")} id="st-items">
        <DataTable<StockRow>
          caption={t("st.items")}
          rows={stock}
          rowKey={(r) => r.item_id}
          minWidth={560}
          empty={t("st.items.empty")}
          alertRow={(r) => r.low}
          columns={[
            { key: "item", label: t("st.col.item"), render: (r) => r.name },
            ...siteColumn<StockRow>(),
            {
              key: "stock",
              label: t("st.col.stock"),
              numeric: true,
              render: (r) => (
                <span className="ov-tags justify-end">
                  {r.in_stock}
                  {r.low && <StatusTag tone="action">{t("st.low")}</StatusTag>}
                </span>
              )
            },
            { key: "out", label: t("st.col.out"), numeric: true, render: (r) => r.out_quantity },
            { key: "min", label: t("st.col.min"), numeric: true, render: (r) => r.min_quantity },
            ...(site && canReview === true
              ? [
                  {
                    key: "change",
                    label: t("st.change"),
                    noPrint: true,
                    render: (r: StockRow) => (
                      <details>
                        <summary className="ax-btn ax-btn-secondary ax-btn-sm list-none">{t("st.change")}</summary>
                        <form action={changeStock} className="mt-2 grid gap-2">
                          {hidden(r.item_id)}
                          <input type="hidden" name="movement_id" value={randomUUID()} />
                          <input name="quantity" type="number" step="1" required aria-label={t("st.addRemove")} placeholder={t("st.addRemove")} className={inputClass} />
                          <PendingButton className="ax-btn ax-btn-secondary ax-btn-sm">{t("st.saveStock")}</PendingButton>
                        </form>
                        <form action={updateItem} className="mt-2 grid gap-2">
                          {hidden(r.item_id)}
                          <input name="name" defaultValue={r.name} maxLength={80} required aria-label={t("st.col.item")} className={inputClass} />
                          <input name="min_quantity" type="number" min="0" step="1" defaultValue={r.min_quantity} required aria-label={t("st.col.min")} className={inputClass} />
                          <PendingButton className="ax-btn ax-btn-secondary ax-btn-sm">{t("st.saveItem")}</PendingButton>
                        </form>
                      </details>
                    )
                  }
                ]
              : [])
          ]}
        />
        {site && canReview === true && (
          <form action={createItem} className="mt-4 grid max-w-md gap-3">
            {hidden()}
            <label className="au-field-row">
              <span className="ax-eyebrow">{t("st.col.item")}</span>
              <input name="name" maxLength={80} required className={inputClass} />
            </label>
            <label className="au-field-row">
              <span className="ax-eyebrow">{t("st.col.min")}</span>
              <input name="min_quantity" type="number" min="0" step="1" defaultValue={0} required className={inputClass} />
            </label>
            <PendingButton className={buttonClass}>{t("st.addItem")}</PendingButton>
          </form>
        )}
      </Card>

      {!site && (
        <Card title={t("ma.sites")} id="st-sites">
          <DataTable
            caption={t("ma.sites")}
            rows={sites}
            rowKey={(s) => s.id}
            minWidth={280}
            empty={t("ma.noSites")}
            columns={[{ key: "name", label: t("common.site"), render: (s) => <Link href={`/store?org=${org}&site=${s.id}`} className="underline">{s.name}</Link> }]}
          />
        </Card>
      )}
    </main>
  );
}
