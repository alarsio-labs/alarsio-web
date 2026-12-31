import { PendingButton } from "@/components/app/pending-button";
import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { buttonClass, inputClass } from "@/components/form";
import { Card } from "@/components/app/card";
import { DataTable } from "@/components/app/data-table";
import { Notice } from "@/components/app/notice";
import { PageHead } from "@/components/app/page-head";
import { StatusTag } from "@/components/app/status-tag";
import { SummaryBar } from "@/components/app/summary-bar";
import { Tabs } from "@/components/app/tabs";
import { dayLabel } from "@/lib/app/dates";
import { istToday } from "@/lib/attendance/time";
import { PHOTO_URL_SECONDS } from "@/lib/cash/list";
import { t as tr, type Key, type Vars } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { messageFor } from "@/lib/messages";
import { readTab } from "@/lib/people/ledger";
import { isSiteRow, rows } from "@/lib/reports/rows";
import {
  ORDER_SELECT,
  PAYMENT_SELECT,
  shownQuantity,
  SUB_SELECT,
  sumBalances,
  TABS,
  WORK_SELECT,
  type Balance,
  type OrderRow,
  type PaymentLine,
  type Subcontractor,
  type WorkLine
} from "@/lib/subcontractors/subcontractors";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";
import { formatPaise } from "@/lib/wages/summary";
import { cancelPayment, cancelWork, createWorkOrder, recordPayment, updateSubcontractor } from "../actions";

// One subcontractor (#478): details, work orders, work done and payments, under RLS, so it covers
// the sites the caller can see. Work done is recorded on the phone; the office can cancel it.

const LIMIT = 500;

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await getLang(), "sc.person") };
}

export default async function SubcontractorPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const lang = await getLang();
  const t = (key: Key, vars?: Vars) => tr(lang, key, vars);
  const { id } = await params;
  const query = await searchParams;
  const org = query.org;
  if (!UUID.test(id) || typeof org !== "string" || !UUID.test(org)) redirect("/dashboard");

  const supabase = await supabaseServer();
  const {
    data: { user }
  } = await getAuthUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(`/subcontractors/${id}?org=${org}`)}`);

  const [{ data: subRow }, { data: canManage }, { data: canView }, { data: canSee }, { data: on }] = await Promise.all([
    supabase.from("subcontractors").select(SUB_SELECT).eq("id", id).eq("org_id", org).maybeSingle(),
    supabase.rpc("can_manage_sites", { p_org_id: org }),
    supabase.rpc("can_view_wages", { p_org_id: org }),
    supabase.rpc("can_see_amounts", { p_org_id: org }),
    supabase.rpc("module_enabled", { p_org_id: org, p_module: "subcontractors" })
  ]);
  if (on !== true || (canManage !== true && canView !== true)) redirect("/dashboard");
  if (!subRow) redirect(`/subcontractors?org=${org}`);
  const sub = subRow as Subcontractor;

  const seesPayments = canView === true && canSee === true;
  const tabs = TABS.filter((x) => x !== "payments" || seesPayments);
  const tab = readTab(query.tab, tabs);
  const [balanceRead, orderRead, workRead, paymentRead, siteRead] = await Promise.all([
    supabase.from("subcontractor_balances").select("billed_paise, paid_paise, balance_paise").eq("org_id", org).eq("subcontractor_id", id),
    supabase.from("work_order_progress").select(ORDER_SELECT).eq("org_id", org).eq("subcontractor_id", id).order("created_at", { ascending: false }).limit(LIMIT),
    supabase.from("work_entry_lines").select(WORK_SELECT).eq("org_id", org).eq("subcontractor_id", id).order("entry_date", { ascending: false }).order("created_at", { ascending: false }).limit(LIMIT),
    supabase.from("subcontractor_payment_lines").select(PAYMENT_SELECT).eq("org_id", org).eq("subcontractor_id", id).order("entry_date", { ascending: false }).limit(LIMIT),
    supabase.from("site_directory").select("id, name, status").eq("org_id", org).order("name")
  ]);

  const orders = (orderRead.data ?? []) as OrderRow[];
  const work = (workRead.data ?? []) as WorkLine[];
  const payments = (paymentRead.data ?? []) as PaymentLine[];
  const sites = rows(siteRead.data, isSiteRow);
  const openSites = sites.filter((s) => s.status !== "archived");
  const siteName = new Map(sites.map((s) => [s.id, s.name]));
  const total = sumBalances((balanceRead.data ?? []) as Balance[]);
  const today = istToday(new Date());
  const error = messageFor(query.error);

  const photosOf = new Map<string, string[]>();
  let photosFailed = false;
  if (tab === "work" && work.length > 0) {
    const found = await supabase
      .from("work_entry_photos")
      .select("entry_id, storage_path")
      .eq("org_id", org)
      .in("entry_id", work.map((w) => w.id))
      .order("created_at");
    const list = (found.data ?? []) as { entry_id: string; storage_path: string }[];
    const signed = list.length > 0 ? await supabase.storage.from("work-entry-photos").createSignedUrls(list.map((p) => p.storage_path), PHOTO_URL_SECONDS) : { data: [] };
    const urlOf = new Map((signed.data ?? []).flatMap((s) => (s.signedUrl && s.path ? [[s.path, s.signedUrl] as const] : [])));
    for (const p of list) {
      const url = urlOf.get(p.storage_path);
      if (url) photosOf.set(p.entry_id, [...(photosOf.get(p.entry_id) ?? []), url]);
      else photosFailed = true;
    }
    photosFailed ||= Boolean(found.error);
  }

  const money = (paise: number | null) => (paise === null ? "" : formatPaise(Number(paise)));
  const site = (siteId: string) => siteName.get(siteId) ?? "—";
  const hidden = (values: Record<string, string>) =>
    Object.entries({ org_id: org, subcontractor_id: id, ...values }).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />);
  const siteSelect = (
    <label className="au-field-row">
      <span className="ax-eyebrow">{t("common.site")}</span>
      <select name="site_id" required className={inputClass}>
        {openSites.map((s) => (
          <option key={s.id} value={s.id}>{s.name}</option>
        ))}
      </select>
    </label>
  );
  const input = (name: string, label: Key, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <label className="au-field-row">
      <span className="ax-eyebrow">{t(label)}</span>
      <input name={name} {...props} className={inputClass} />
    </label>
  );
  const cancelBox = (action: (form: FormData) => Promise<void>, values: Record<string, string>) => (
    <details>
      <summary className="ax-btn ax-btn-secondary ax-btn-sm list-none">{t("sc.cancel")}</summary>
      <form action={action} className="mt-2">
        {hidden({ ...values, new_id: randomUUID() })}
        <PendingButton className="ax-btn ax-btn-secondary ax-btn-sm">{t("sc.cancelConfirm")}</PendingButton>
      </form>
    </details>
  );

  return (
    <main className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:py-10">
      <div>
        <Link href={`/subcontractors?org=${org}`} className="app-back">← {t("link.subcontractors")}</Link>
        <PageHead eyebrow={t("sc.person")} title={sub.name} />
      </div>
      {seesPayments && !balanceRead.error && (
        <SummaryBar
          items={[
            { label: t("sc.billed"), value: formatPaise(total.billed_paise) },
            { label: t("sc.paid"), value: formatPaise(total.paid_paise) },
            { label: t("cl.balance"), value: formatPaise(total.balance_paise) }
          ]}
        />
      )}
      {error && <Notice kind="error">{error}</Notice>}
      {query.saved === "1" && !error && <Notice kind="info">{t("form.saved")}</Notice>}
      {(balanceRead.error || orderRead.error || workRead.error || paymentRead.error) && <Notice kind="error">{t("common.loadFailed")}</Notice>}
      {canSee !== true && <Notice kind="info">{t("money.hidden")}</Notice>}
      {Math.max(work.length, payments.length) >= LIMIT && <Notice kind="info">{t("pp.capped", { n: LIMIT })}</Notice>}

      <Tabs label={t("pp.tabs")} current={tab} tabs={tabs.map((x) => ({ id: x, label: t(`sc.tab.${x}`), href: `/subcontractors/${id}?org=${org}&tab=${x}` }))} />

      {tab === "details" && (
        <Card title={t("sc.tab.details")} id="sc-details">
          {canManage === true ? (
            <form action={updateSubcontractor} className="grid max-w-md gap-3">
              {hidden({})}
              {input("name", "ma.name", { defaultValue: sub.name, maxLength: 100, required: true })}
              {input("phone", "sc.phone", { type: "tel", defaultValue: sub.phone ?? "", maxLength: 20 })}
              {input("work_types", "sc.workTypes", { defaultValue: sub.work_types ?? "", maxLength: 200 })}
              <PendingButton className={buttonClass}>{t("sc.save")}</PendingButton>
            </form>
          ) : (
            <dl className="grid gap-2">
              <div><dt className="ax-eyebrow">{t("sc.phone")}</dt><dd>{sub.phone ?? "—"}</dd></div>
              <div><dt className="ax-eyebrow">{t("sc.workTypes")}</dt><dd>{sub.work_types ?? "—"}</dd></div>
            </dl>
          )}
        </Card>
      )}

      {tab === "orders" && (
        <Card title={t("sc.tab.orders")} id="sc-orders">
          <DataTable<OrderRow>
            caption={t("sc.tab.orders")}
            rows={orders}
            rowKey={(o) => o.id}
            minWidth={720}
            empty={t("sc.noOrders")}
            alertRow={(o) => o.over_quantity}
            columns={[
              { key: "work", label: t("sc.work"), render: (o) => o.work_type },
              { key: "site", label: t("common.site"), render: (o) => site(o.site_id) },
              { key: "quantity", label: t("sc.quantity"), numeric: true, render: (o) => `${shownQuantity(o.quantity)} ${o.unit}` },
              {
                key: "done",
                label: t("sc.done"),
                numeric: true,
                render: (o) => (
                  <span className="ov-tags justify-end">
                    {shownQuantity(o.done_quantity)}
                    {o.over_quantity && <StatusTag tone="action">{t("sc.over")}</StatusTag>}
                  </span>
                )
              },
              ...(canSee === true
                ? [
                    { key: "rate", label: t("sc.rate"), numeric: true, render: (o: OrderRow) => money(o.rate_paise) },
                    { key: "total", label: t("sc.total"), numeric: true, render: (o: OrderRow) => money(o.total_paise) }
                  ]
                : [])
            ]}
          />
          {canManage === true && canSee === true && openSites.length > 0 && (
            <form action={createWorkOrder} className="mt-4 grid max-w-md gap-3">
              {hidden({ order_id: randomUUID() })}
              {siteSelect}
              {input("work_type", "sc.work", { maxLength: 80, required: true })}
              {input("quantity", "sc.quantity", { type: "number", min: "0.001", step: "0.001", required: true })}
              {input("unit", "sc.unit", { maxLength: 20, required: true })}
              {input("rate", "sc.rate", { type: "number", min: "0.01", step: "0.01", required: true })}
              <PendingButton className={buttonClass}>{t("sc.addOrder")}</PendingButton>
            </form>
          )}
        </Card>
      )}

      {tab === "work" && (
        <Card title={t("sc.tab.work")} id="sc-work">
          {photosFailed && <Notice kind="error">{t("pp.photosFailed")}</Notice>}
          <DataTable<WorkLine>
            caption={t("sc.tab.work")}
            rows={work}
            rowKey={(w) => w.id}
            minWidth={720}
            empty={t("sc.noWork")}
            columns={[
              { key: "date", label: t("common.date"), render: (w) => dayLabel(w.entry_date, lang) },
              { key: "site", label: t("common.site"), render: (w) => site(w.site_id) },
              { key: "work", label: t("sc.work"), render: (w) => w.work_type },
              { key: "quantity", label: t("sc.quantity"), numeric: true, render: (w) => `${shownQuantity(w.quantity)} ${w.unit}` },
              ...(canSee === true ? [{ key: "amount", label: t("cl.amount"), numeric: true, render: (w: WorkLine) => money(w.amount_paise) }] : []),
              { key: "note", label: t("cl.note"), render: (w) => w.note ?? "" },
              {
                key: "photos",
                label: t("sc.photos"),
                noPrint: true,
                render: (w) => (
                  <span className="ov-tags">
                    {(photosOf.get(w.id) ?? []).map((url, i) => (
                      <a key={url} href={url} target="_blank" rel="noreferrer" className="underline">{t("cash.photo", { n: i + 1 })}</a>
                    ))}
                  </span>
                )
              },
              {
                key: "status",
                label: t("common.status"),
                render: (w) => {
                  if (w.cancelled || w.reverses_id) return <StatusTag tone="muted">{t("cl.cancelled")}</StatusTag>;
                  if (canManage !== true) return "";
                  return cancelBox(cancelWork, { entry_id: w.id, work_order_id: w.work_order_id, entry_date: w.entry_date, quantity: String(w.quantity) });
                }
              }
            ]}
          />
        </Card>
      )}

      {tab === "payments" && (
        <Card title={t("sc.tab.payments")} id="sc-payments">
          <DataTable<PaymentLine>
            caption={t("sc.tab.payments")}
            rows={payments}
            rowKey={(p) => p.id}
            minWidth={600}
            empty={t("pp.noPaid")}
            columns={[
              { key: "date", label: t("common.date"), render: (p) => dayLabel(p.entry_date, lang) },
              { key: "site", label: t("common.site"), render: (p) => site(p.site_id) },
              { key: "amount", label: t("cl.amount"), numeric: true, render: (p) => money(p.amount_paise) },
              { key: "note", label: t("cl.note"), render: (p) => p.note ?? "" },
              {
                key: "status",
                label: t("common.status"),
                render: (p) =>
                  p.cancelled ? (
                    <StatusTag tone="muted">{t("cl.cancelled")}</StatusTag>
                  ) : (
                    cancelBox(cancelPayment, { payment_id: p.id, site_id: p.site_id, entry_date: p.entry_date, amount_paise: String(p.amount_paise) })
                  )
              }
            ]}
          />
          {openSites.length > 0 && (
            <form action={recordPayment} className="mt-4 grid max-w-md gap-3">
              {hidden({ payment_id: randomUUID() })}
              {siteSelect}
              {input("entry_date", "common.date", { type: "date", defaultValue: today, max: today, required: true })}
              {input("amount", "cl.amount", { type: "number", min: "0.01", step: "0.01", required: true })}
              {input("note", "cl.note", { maxLength: 300 })}
              <PendingButton className={buttonClass}>{t("sc.pay")}</PendingButton>
            </form>
          )}
        </Card>
      )}
    </main>
  );
}
