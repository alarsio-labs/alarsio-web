import { PendingButton } from "@/components/app/pending-button";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { buttonClasses } from "@/components/app/button";
import { Card } from "@/components/app/card";
import { DataTable } from "@/components/app/data-table";
import { ExportBar } from "@/components/app/export-bar";
import { Notice } from "@/components/app/notice";
import { PageHead } from "@/components/app/page-head";
import { t as tr, type Key, type Vars } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { amountInWords, INVOICE_SELECT, LINE_SELECT, money, stateName, type InvoiceRow, type LineRow } from "@/lib/invoices/invoices";
import { messageFor } from "@/lib/messages";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";
import { issueInvoice } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await getLang(), "link.invoices") };
}

// One invoice or credit note, laid out to print. "PDF" is the print dialog's Save as PDF.
export default async function InvoicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const org = typeof query.org === "string" && UUID.test(query.org) ? query.org : null;
  if (!org || !UUID.test(id)) redirect("/dashboard");

  const {
    data: { user }
  } = await getAuthUser();
  if (!user) redirect("/sign-in");

  const lang = await getLang();
  const t = (key: Key, vars?: Vars) => tr(lang, key, vars);
  const supabase = await supabaseServer();
  const [{ data: on }, { data: row }, { data: lineData }, { data: creditData }] = await Promise.all([
    supabase.rpc("module_enabled", { p_org_id: org, p_module: "company_invoice" }),
    supabase.from("client_invoices").select(INVOICE_SELECT).eq("org_id", org).eq("id", id).maybeSingle(),
    supabase.from("client_invoice_lines").select(LINE_SELECT).eq("invoice_id", id).order("position"),
    supabase.from("client_invoices").select("id, number, total_paise").eq("corrects_id", id).order("created_at")
  ]);
  // RLS returns no row to anyone who may not see it.
  if (on !== true || !row) redirect("/dashboard");

  const invoice = row as InvoiceRow;
  const lines = (lineData ?? []) as LineRow[];
  const credits = (creditData ?? []) as { id: string; number: string | null; total_paise: number }[];
  const source = invoice.corrects_id
    ? (await supabase.from("client_invoices").select("number").eq("id", invoice.corrects_id).maybeSingle()).data
    : null;
  const draft = invoice.status === "draft";
  const kind = t(invoice.kind === "credit_note" ? "iv.credit" : "iv.invoice");
  const rate = invoice.gst_rate_bp / 100;
  const intra = invoice.supply_state === invoice.seller_state;
  const error = messageFor(query.error);

  const totals: [string, string][] = [
    [t("iv.taxable"), money(invoice.taxable_paise)],
    ...(intra
      ? ([
          [t("iv.cgst", { rate: rate / 2 }), money(invoice.cgst_paise)],
          [t("iv.sgst", { rate: rate / 2 }), money(invoice.sgst_paise)]
        ] as [string, string][])
      : ([[t("iv.igst", { rate }), money(invoice.igst_paise)]] as [string, string][])),
    [t("iv.roundOff"), money(invoice.round_off_paise)],
    [t("iv.total"), money(invoice.total_paise)]
  ];

  const party = (title: string, name: string, address: string, gstinNumber: string | null, stateCode: string) => (
    <div>
      <h2 className="ax-eyebrow">{title}</h2>
      <p className="font-bold">{name}</p>
      <p className="whitespace-pre-line">{address}</p>
      {gstinNumber && <p>{t("iv.gstin")}: {gstinNumber}</p>}
      <p>{t("iv.state")}: {stateName(stateCode)} ({stateCode})</p>
    </div>
  );

  return (
    <main className="mx-auto grid max-w-4xl gap-6 px-4 py-8 sm:py-10">
      <div>
        <Link href={`/invoices?org=${org}`} className="app-back">← {t("link.invoices")}</Link>
        <PageHead eyebrow={`${invoice.number ?? t("iv.draft")} · ${invoice.invoice_date}`} title={kind} />
      </div>

      {error && <Notice kind="error">{error}</Notice>}
      {query.saved === "1" && !error && <div className="ax-noprint"><Notice kind="info">{t("form.saved")}</Notice></div>}
      {draft && <Notice kind="info">{t("iv.draftNote")}</Notice>}

      <div className="ax-noprint flex flex-wrap items-end gap-3">
        {draft ? (
          <>
            <Link href={`/invoices/new?org=${org}&site=${invoice.site_id}&draft=${invoice.id}`} className={buttonClasses("secondary")}>{t("iv.edit")}</Link>
            <form action={issueInvoice}>
              <input type="hidden" name="org_id" value={org} />
              <input type="hidden" name="invoice_id" value={invoice.id} />
              <PendingButton className={buttonClasses()}>{t("iv.issue")}</PendingButton>
            </form>
            <p>{t("iv.issueNote")}</p>
          </>
        ) : (
          invoice.kind === "invoice" && (
            <Link href={`/invoices/new?org=${org}&site=${invoice.site_id}&corrects=${invoice.id}`} className={buttonClasses("secondary")}>{t("iv.newCredit")}</Link>
          )
        )}
        <ExportBar />
      </div>

      {source?.number && <p>{t("iv.corrects", { n: source.number })}</p>}

      <div className="grid gap-6 sm:grid-cols-2">
        {party(t("iv.from"), invoice.seller_name, invoice.seller_address, invoice.seller_gstin, invoice.seller_state)}
        {party(t("iv.to"), invoice.client_name, invoice.client_address, invoice.client_gstin, invoice.client_state)}
      </div>
      <p>{t("iv.supplyState")}: {stateName(invoice.supply_state)} ({invoice.supply_state})</p>

      <DataTable<LineRow>
        caption={t("iv.lines")}
        rows={lines}
        rowKey={(l) => l.id}
        minWidth={560}
        empty={t("iv.empty")}
        columns={[
          { key: "description", label: t("iv.description"), render: (l) => l.description },
          { key: "sac", label: t("iv.sac"), render: (l) => l.sac },
          { key: "quantity", label: t("iv.quantity"), render: (l) => `${Number(l.quantity)} ${l.unit}` },
          { key: "rate", label: t("iv.rate"), render: (l) => money(l.rate_paise) },
          { key: "amount", label: t("iv.amount"), render: (l) => money(l.amount_paise) }
        ]}
      />

      <dl className="ml-auto grid w-full max-w-xs grid-cols-2 gap-x-4 gap-y-1">
        {totals.map(([label, value], i) => (
          <div key={label} className={`contents ${i === totals.length - 1 ? "font-bold" : ""}`}>
            <dt>{label}</dt>
            <dd className="text-right tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="font-bold">{amountInWords(invoice.total_paise)}</p>
      <p className="mt-10 text-right">{invoice.seller_name}<br />{t("iv.signature")}</p>

      {credits.length > 0 && (
        <div className="ax-noprint">
          <Card title={t("iv.creditNotes")} id="iv-credits">
            <DataTable
              caption={t("iv.creditNotes")}
              rows={credits}
              rowKey={(c) => c.id}
              minWidth={280}
              empty={t("iv.empty")}
              columns={[
                { key: "number", label: t("iv.col.number"), render: (c) => <Link href={`/invoices/${c.id}?org=${org}`} className="underline">{c.number ?? t("iv.draft")}</Link> },
                { key: "total", label: t("iv.col.total"), render: (c) => money(c.total_paise) }
              ]}
            />
          </Card>
        </div>
      )}
    </main>
  );
}
