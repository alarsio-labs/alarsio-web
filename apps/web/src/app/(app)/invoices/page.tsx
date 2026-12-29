import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card } from "@/components/app/card";
import { DataTable } from "@/components/app/data-table";
import { Notice } from "@/components/app/notice";
import { PageHead } from "@/components/app/page-head";
import { StatusTag } from "@/components/app/status-tag";
import { t as tr, type Key, type Vars } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { INVOICE_SELECT, money, type InvoiceRow } from "@/lib/invoices/invoices";
import { messageFor } from "@/lib/messages";
import { siteFilter } from "@/lib/sites/filter";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";

const PAGE = 50;

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await getLang(), "link.invoices") };
}

// Invoices and credit notes, newest first (ADR-094, #482). RLS shows the owner every site's, an
// accountant their sites', and nothing to someone amounts are hidden from.
export default async function InvoicesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const org = typeof params.org === "string" && UUID.test(params.org) ? params.org : null;
  if (!org) redirect("/dashboard");
  const siteParam = siteFilter(params.site);
  const page = Math.max(1, Math.floor(Number(params.page) || 1));

  const {
    data: { user }
  } = await getAuthUser();
  if (!user) redirect("/sign-in");

  const lang = await getLang();
  const t = (key: Key, vars?: Vars) => tr(lang, key, vars);
  const supabase = await supabaseServer();
  // One row past the page says whether there are older ones.
  let query = supabase
    .from("client_invoices")
    .select(INVOICE_SELECT)
    .eq("org_id", org)
    .order("invoice_date", { ascending: false })
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE, page * PAGE);
  if (siteParam) query = query.eq("site_id", siteParam);
  const [{ data: orgRow }, { data: on }, { data: canView }, { data: canSee }, { data: siteData }, { data: found, error }] = await Promise.all([
    supabase.from("organizations").select("name").eq("id", org).maybeSingle(),
    supabase.rpc("module_enabled", { p_org_id: org, p_module: "company_invoice" }),
    supabase.rpc("can_view_wages", { p_org_id: org }),
    supabase.rpc("can_see_amounts", { p_org_id: org }),
    supabase.from("site_directory").select("id, name, status").eq("org_id", org).order("name"),
    query
  ]);
  if (!orgRow || on !== true) redirect("/dashboard");
  // The menu is drawn from the role alone, so someone amounts are hidden from is told why.
  if (canView !== true || canSee !== true) {
    return (
      <main className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:py-10">
        <PageHead eyebrow={orgRow.name} title={t("link.invoices")} />
        <Notice kind="error">{messageFor("invoice_forbidden")}</Notice>
      </main>
    );
  }

  const sites = (siteData ?? []) as { id: string; name: string; status: string }[];
  const billable = sites.filter((s) => s.status !== "archived" && (!siteParam || s.id === siteParam));
  const siteName = new Map(sites.map((s) => [s.id, s.name]));
  const all = (found ?? []) as InvoiceRow[];
  const href = (to: number) => `/invoices?org=${org}${siteParam ? `&site=${siteParam}` : ""}&page=${to}`;

  return (
    <main className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:py-10">
      <div>
        {siteParam && <Link href={`/invoices?org=${org}`} className="app-back">← {t("att.allSites")}</Link>}
        <PageHead eyebrow={orgRow.name} title={siteParam ? (siteName.get(siteParam) ?? t("link.invoices")) : t("link.invoices")} />
      </div>

      {error && <Notice kind="error">{t("common.loadFailed")}</Notice>}

      <Card title={t("link.invoices")} id="iv-list">
        <DataTable<InvoiceRow>
          caption={t("link.invoices")}
          rows={all.slice(0, PAGE)}
          rowKey={(r) => r.id}
          minWidth={560}
          empty={t("iv.empty")}
          columns={[
            {
              key: "number",
              label: t("iv.col.number"),
              render: (r) => (
                <span className="ov-tags">
                  <Link href={`/invoices/${r.id}?org=${org}`} className="underline">{r.number ?? t("iv.draft")}</Link>
                  {r.kind === "credit_note" && <StatusTag tone="muted">{t("iv.credit")}</StatusTag>}
                </span>
              )
            },
            { key: "date", label: t("iv.col.date"), render: (r) => r.invoice_date },
            { key: "client", label: t("iv.col.client"), render: (r) => r.client_name },
            { key: "site", label: t("common.site"), render: (r) => <Link href={`/invoices?org=${org}&site=${r.site_id}`} className="underline">{siteName.get(r.site_id) ?? t("common.site")}</Link> },
            { key: "total", label: t("iv.col.total"), render: (r) => money(r.total_paise) },
            { key: "status", label: t("iv.col.status"), render: (r) => <StatusTag tone={r.status === "issued" ? "ink" : "muted"}>{t(r.status === "issued" ? "iv.issued" : "iv.draft")}</StatusTag> }
          ]}
        />
        {(page > 1 || all.length > PAGE) && (
          <p className="ax-pager">
            {page > 1 && <Link href={href(page - 1)} className="underline">{t("list.prev")}</Link>}
            {all.length > PAGE && <Link href={href(page + 1)} className="underline">{t("list.next")}</Link>}
          </p>
        )}
      </Card>

      <Card title={t("iv.pickSite")} id="iv-new">
        <DataTable
          caption={t("iv.pickSite")}
          rows={billable}
          rowKey={(s) => s.id}
          minWidth={280}
          empty={t("ma.noSites")}
          columns={[{ key: "name", label: t("common.site"), render: (s) => <Link href={`/invoices/new?org=${org}&site=${s.id}`} className="underline">{s.name}</Link> }]}
        />
      </Card>
    </main>
  );
}
