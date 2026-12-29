import type { Metadata } from "next";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHead } from "@/components/app/page-head";
import { istToday } from "@/lib/attendance/time";
import { t as tr, type Key, type Vars } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { INVOICE_SELECT, LINE_SELECT, type InvoiceRow, type LineRow } from "@/lib/invoices/invoices";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";
import { InvoiceForm, type Header } from "./invoice-form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await getLang(), "iv.new") };
}

const id = (v: unknown): string | null => (typeof v === "string" && UUID.test(v) ? v : null);

// A new invoice, a draft being changed (?draft=) or a credit note for an issued one (?corrects=).
export default async function InvoiceFormPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const org = id(params.org);
  const site = id(params.site);
  const draftId = id(params.draft);
  const correctsParam = id(params.corrects);
  if (!org || !site) redirect("/dashboard");

  const {
    data: { user }
  } = await getAuthUser();
  if (!user) redirect("/sign-in");

  const lang = await getLang();
  const t = (key: Key, vars?: Vars) => tr(lang, key, vars);
  const supabase = await supabaseServer();
  const invoices = () => supabase.from("client_invoices").select(INVOICE_SELECT).eq("org_id", org);
  const [{ data: on }, { data: allowed }, { data: siteRow }, draftRes] = await Promise.all([
    supabase.rpc("module_enabled", { p_org_id: org, p_module: "company_invoice" }),
    supabase.rpc("can_invoice_site", { p_site_id: site }),
    supabase.from("site_directory").select("name").eq("org_id", org).eq("id", site).maybeSingle(),
    draftId ? invoices().eq("id", draftId).eq("site_id", site).eq("status", "draft").maybeSingle() : Promise.resolve({ data: null })
  ]);
  if (on !== true || allowed !== true || !siteRow) redirect("/dashboard");

  const draft = draftRes.data as InvoiceRow | null;
  if (draftId && !draft) redirect(`/invoices?org=${org}`);
  const correctsId = draft ? draft.corrects_id : correctsParam;

  // A new invoice starts from the last one: our details from the organisation's, the client's
  // from this site's. A new credit note starts with its invoice's lines.
  let header: Header = draft ?? {};
  if (!draft && !correctsId) {
    const newest = () => invoices().eq("kind", "invoice").order("created_at", { ascending: false }).limit(1);
    const [seller, client] = await Promise.all([newest().maybeSingle(), newest().eq("site_id", site).maybeSingle()]);
    const s = seller.data as InvoiceRow | null;
    const c = client.data as InvoiceRow | null;
    header = {
      ...(s && { seller_name: s.seller_name, seller_address: s.seller_address, seller_gstin: s.seller_gstin, seller_state: s.seller_state }),
      ...(c && { client_name: c.client_name, client_address: c.client_address, client_gstin: c.client_gstin, client_state: c.client_state, supply_state: c.supply_state, gst_rate_bp: c.gst_rate_bp })
    };
  }
  const linesFrom = draft?.id ?? correctsId;
  const { data: lineData } = linesFrom
    ? await supabase.from("client_invoice_lines").select(LINE_SELECT).eq("invoice_id", linesFrom).order("position")
    : { data: [] };

  const title = draft ? t("iv.edit") : correctsId ? t("iv.newCredit") : t("iv.new");

  return (
    <main className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:py-10">
      <div>
        <Link href={`/invoices?org=${org}`} className="app-back">← {t("link.invoices")}</Link>
        <PageHead eyebrow={siteRow.name ?? ""} title={title} />
      </div>
      <InvoiceForm
        org={org}
        site={site}
        invoiceId={draft?.id ?? randomUUID()}
        correctsId={correctsId}
        date={draft?.invoice_date ?? istToday(new Date())}
        header={header}
        lines={(lineData ?? []) as LineRow[]}
      />
    </main>
  );
}
