import { PendingButton } from "@/components/app/pending-button";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";
import { messageFor } from "@/lib/messages";
import { Field, buttonClass, inputClass } from "@/components/form";
import { dayLabel } from "@/lib/app/dates";
import { todayInIndia } from "@/lib/dates";
import { isSiteRow, rows } from "@/lib/reports/rows";
import { formatPaise, formatQuantity } from "@/lib/wages/summary";
import { t as tr } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { Card } from "@/components/app/card";
import { DataTable } from "@/components/app/data-table";
import { Notice } from "@/components/app/notice";
import { PageHead } from "@/components/app/page-head";
import { StatusTag } from "@/components/app/status-tag";
import { cancelPayment, recordPayment } from "./actions";

// The contractor ledger (ADR-091): working days, earned, paid and balance. contractor_ledger()
// decides who may read it and gives a hidden user no amounts.

type Line = {
  contractor_id: string;
  name: string;
  working_days: number;
  earned_paise: number | null;
  paid_paise: number | null;
  balance_paise: number | null;
  no_rate_days: number;
};

type Payment = {
  id: string;
  contractor_id: string;
  site_id: string;
  entry_date: string;
  amount_paise: number;
  note: string | null;
  cancelled: boolean;
};

const LIMIT = 100;

export async function generateMetadata() {
  return { title: tr(await getLang(), "cl.title") };
}

export default async function ContractorLedgerPage({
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
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(`/wages/contractors?org=${org}`)}`);

  const [{ data: orgRow }, { data: canView }, { data: canSee }, ledger, { data: siteData }, { data: paymentData }] =
    await Promise.all([
      supabase.from("organizations").select("name").eq("id", org).maybeSingle(),
      supabase.rpc("can_view_wages", { p_org_id: org }),
      supabase.rpc("can_see_amounts", { p_org_id: org }),
      supabase.rpc("contractor_ledger", { p_org_id: org }),
      supabase.from("site_directory").select("id, name, status").eq("org_id", org).order("name"),
      supabase
        .from("contractor_payment_lines")
        .select("id, contractor_id, site_id, entry_date, amount_paise, note, cancelled")
        .eq("org_id", org)
        .order("entry_date", { ascending: false })
        .order("id")
        .limit(LIMIT)
    ]);
  if (!orgRow || canView !== true) redirect("/dashboard");

  const lines = (ledger.data ?? []) as Line[];
  const payments = (paymentData ?? []) as Payment[];
  const sites = rows(siteData, isSiteRow);
  const siteName = new Map(sites.map((s) => [s.id, s.name]));
  const contractorName = new Map(lines.map((l) => [l.contractor_id, l.name]));
  const seesAmounts = canSee === true;
  const money = (paise: number | null) => (paise === null ? "" : formatPaise(Number(paise)));
  const noRate = lines.reduce((n, l) => n + Number(l.no_rate_days), 0);
  const today = todayInIndia();
  const error = messageFor(params.error);

  return (
    <main className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:py-10">
      <div>
        <Link href={`/wages?org=${org}`} className="app-back">← {t("wg.title")}</Link>
        <PageHead eyebrow={orgRow.name} title={t("cl.title")} />
      </div>
      {error && <Notice kind="error">{error}</Notice>}
      {params.saved === "1" && !error && <Notice kind="info">{t("form.saved")}</Notice>}
      {ledger.error && <Notice kind="error">{t("cl.failed")}</Notice>}
      {!seesAmounts && <Notice kind="info">{t("money.hidden")}</Notice>}
      {seesAmounts && noRate > 0 && <Notice kind="error">{t("cl.noRate", { n: noRate })}</Notice>}

      {!ledger.error && (
        <Card title={t("cl.title")} id="cl-ledger">
          {seesAmounts && <p className="ax-empty mb-3">{t("cl.paidNote")}</p>}
          <DataTable<Line>
            caption={t("cl.title")}
            rows={lines}
            rowKey={(l) => l.contractor_id}
            minWidth={seesAmounts ? 640 : 320}
            empty={t("cl.empty")}
            columns={[
              { key: "name", label: t("wk.gang.col"), render: (l) => <Link href={`/wages/contractors/${l.contractor_id}?org=${org}`} className="underline">{l.name}</Link> },
              { key: "days", label: t("cl.days"), numeric: true, render: (l) => formatQuantity(Number(l.working_days)) },
              ...(seesAmounts
                ? [
                    { key: "earned", label: t("wg.col.earned"), numeric: true, render: (l: Line) => money(l.earned_paise) },
                    { key: "paid", label: t("cl.paid"), numeric: true, render: (l: Line) => money(l.paid_paise) },
                    { key: "balance", label: t("cl.balance"), numeric: true, render: (l: Line) => money(l.balance_paise) }
                  ]
                : [])
            ]}
          />
        </Card>
      )}

      {seesAmounts && !ledger.error && lines.length > 0 && (
        <div className="ov-columns">
          <Card title={t("cl.record")} id="cl-record">
            <form action={recordPayment} className="space-y-4">
              <input type="hidden" name="org_id" value={org} />
              {/* One id per form: sending it twice records one payment, not two. */}
              <input type="hidden" name="payment_id" value={crypto.randomUUID()} />
              <Field label={t("wk.gang.col")}>
                <select name="contractor_id" required defaultValue="" className={inputClass}>
                  <option value="" disabled>{t("cl.choose")}</option>
                  {lines.map((l) => <option key={l.contractor_id} value={l.contractor_id}>{l.name}</option>)}
                </select>
              </Field>
              <Field label={t("common.site")}>
                <select name="site_id" required className={inputClass}>
                  {sites.filter((s) => s.status !== "archived").map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </Field>
              <Field label={t("cl.amount")}>
                <input name="amount" required inputMode="decimal" className={inputClass} />
              </Field>
              <Field label={t("common.date")}>
                <input name="paid_on" type="date" required defaultValue={today} max={today} className={inputClass} />
              </Field>
              <Field label={t("cl.note")}>
                <input name="note" maxLength={500} className={inputClass} />
              </Field>
              <PendingButton className={buttonClass}>{t("cl.record")}</PendingButton>
            </form>
          </Card>

          <Card title={t("cl.payments")} id="cl-payments">
            <DataTable<Payment>
              caption={t("cl.payments")}
              rows={payments}
              rowKey={(p) => p.id}
              minWidth={640}
              empty={t("cl.noPayments")}
              columns={[
                { key: "date", label: t("common.date"), render: (p) => dayLabel(p.entry_date, lang) },
                { key: "name", label: t("wk.gang.col"), render: (p) => contractorName.get(p.contractor_id) ?? "" },
                { key: "site", label: t("common.site"), render: (p) => siteName.get(p.site_id) ?? "" },
                { key: "amount", label: t("cl.amount"), numeric: true, render: (p) => money(p.amount_paise) },
                { key: "note", label: t("cl.note"), render: (p) => p.note ?? "" },
                {
                  key: "cancel",
                  label: t("cl.cancel"),
                  render: (p) =>
                    p.cancelled ? (
                      <StatusTag tone="muted">{t("cl.cancelled")}</StatusTag>
                    ) : (
                      <form action={cancelPayment}>
                        <input type="hidden" name="org_id" value={org} />
                        <input type="hidden" name="payment_id" value={p.id} />
                        <input type="hidden" name="reversal_id" value={crypto.randomUUID()} />
                        <PendingButton className="ax-btn ax-btn-secondary ax-btn-sm">{t("cl.cancel")}</PendingButton>
                      </form>
                    )
                }
              ]}
            />
          </Card>
        </div>
      )}
    </main>
  );
}
