import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";
import { dayLabel } from "@/lib/app/dates";
import { todayInIndia } from "@/lib/dates";
import { isSiteRow, rows } from "@/lib/reports/rows";
import { formatPaise, formatQuantity } from "@/lib/wages/summary";
import { monthRange, readTab } from "@/lib/people/ledger";
import { t as tr } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { Card } from "@/components/app/card";
import { DataTable } from "@/components/app/data-table";
import { MonthAttendance, type DayEntry } from "@/components/app/month-attendance";
import { Notice } from "@/components/app/notice";
import { PageHead } from "@/components/app/page-head";
import { StatusTag } from "@/components/app/status-tag";
import { SummaryBar } from "@/components/app/summary-bar";
import { Tabs } from "@/components/app/tabs";

// One labour contractor (#470). The totals are contractor_ledger()'s; the lists below are read
// under RLS, so they cover the same sites.

type Line = { contractor_id: string; working_days: number; earned_paise: number | null; paid_paise: number | null; balance_paise: number | null; no_rate_days: number };
type Payment = { id: string; site_id: string; entry_date: string; amount_paise: number; note: string | null; cancelled: boolean };
type GangAdvance = { id: string; site_id: string; worker_id: string; paid_on: string; amount_paise: number; reverses_id: string | null };
type Member = { id: string; code: string; full_name: string; trade: string; status: string };
type Paid = { id: string; date: string; site: string; to: string; paise: number; note: string; cancelled: boolean };

const TABS = ["payments", "workers", "attendance", "details"] as const;
const LIMIT = 200;

export async function generateMetadata() {
  return { title: tr(await getLang(), "pp.contractorEyebrow") };
}

export default async function ContractorPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const lang = await getLang();
  const t = (key: Parameters<typeof tr>[1], vars?: Parameters<typeof tr>[2]) => tr(lang, key, vars);
  const { id } = await params;
  const query = await searchParams;
  const org = query.org;
  if (!UUID.test(id) || typeof org !== "string" || !UUID.test(org)) redirect("/dashboard");

  const supabase = await supabaseServer();
  const {
    data: { user }
  } = await getAuthUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(`/wages/contractors/${id}?org=${org}`)}`);

  const [{ data: contractor }, { data: canView }, { data: canSee }] = await Promise.all([
    supabase.from("labour_contractors").select("id, name, phone").eq("id", id).eq("org_id", org).maybeSingle(),
    supabase.rpc("can_view_wages", { p_org_id: org }),
    supabase.rpc("can_see_amounts", { p_org_id: org })
  ]);
  if (canView !== true) redirect("/dashboard");
  if (!contractor) redirect(`/wages/contractors?org=${org}`);

  const tab = readTab(query.tab, TABS);
  const range = monthRange(query.month, todayInIndia());
  const none = Promise.resolve({ data: [] as unknown[], error: null });
  const [ledger, sitesRes, membersRes, daysRes, paymentsRes, advancesRes] = await Promise.all([
    supabase.rpc("contractor_ledger", { p_org_id: org }),
    supabase.from("site_directory").select("id, name, status").eq("org_id", org),
    // Workers in the gang now; past days keep the gang they were saved with.
    supabase.from("workers").select("id, code, full_name, trade, status").eq("org_id", org).eq("contractor_id", id).order("full_name"),
    tab === "attendance"
      ? supabase
          .from("approved_attendance_days")
          .select("entry_id, site_id, worker_id, work_date, status, overtime_hours")
          .eq("org_id", org)
          .eq("contractor_id", id)
          .gte("work_date", range.from)
          .lte("work_date", range.to)
          .order("work_date")
      : none,
    tab === "payments"
      ? supabase
          .from("contractor_payment_lines")
          .select("id, site_id, entry_date, amount_paise, note, cancelled")
          .eq("org_id", org)
          .eq("contractor_id", id)
          .order("entry_date", { ascending: false })
          .limit(LIMIT)
      : none,
    tab === "payments"
      ? supabase
          .from("worker_advances")
          .select("id, site_id, worker_id, paid_on, amount_paise, reverses_id")
          .eq("org_id", org)
          .eq("contractor_id", id)
          .order("paid_on", { ascending: false })
          .limit(LIMIT)
      : none
  ]);

  const line = ((ledger.data ?? []) as Line[]).find((l) => l.contractor_id === id);
  const members = (membersRes.data ?? []) as Member[];
  const siteName = new Map(rows(sitesRes.data, isSiteRow).map((s) => [s.id, s.name]));
  const seesAmounts = canSee === true;
  const money = (paise: number | null) => (paise === null ? "" : formatPaise(Number(paise)));

  // An advance to a worker who has since left the gang still counts, so names come from the rows.
  const days = (daysRes.data ?? []) as DayEntry[];
  const advances = (advancesRes.data ?? []) as GangAdvance[];
  const workerIds = [...new Set([...days, ...advances].map((r) => r.worker_id))];
  const { data: named } = workerIds.length > 0 ? await supabase.from("workers").select("id, full_name").in("id", workerIds) : { data: [] };
  const workerName = new Map(((named ?? []) as { id: string; full_name: string }[]).map((w) => [w.id, w.full_name]));

  const reversed = new Set(advances.flatMap((a) => (a.reverses_id ? [a.reverses_id] : [])));
  const paid: Paid[] = [
    ...((paymentsRes.data ?? []) as Payment[]).map((p) => ({
      id: p.id,
      date: p.entry_date,
      site: siteName.get(p.site_id) ?? "—",
      to: contractor.name,
      paise: Number(p.amount_paise),
      note: p.note ?? "",
      cancelled: p.cancelled
    })),
    ...advances.map((a) => ({
      id: a.id,
      date: a.paid_on,
      site: siteName.get(a.site_id) ?? "—",
      to: workerName.get(a.worker_id) ?? "—",
      paise: a.reverses_id ? -Number(a.amount_paise) : Number(a.amount_paise),
      note: t("pp.advance"),
      cancelled: Boolean(a.reverses_id) || reversed.has(a.id)
    }))
  ].sort((a, b) => b.date.localeCompare(a.date));
  const failed = [ledger, membersRes, daysRes, paymentsRes, advancesRes].some((r) => r.error);
  const capped = (paymentsRes.data?.length ?? 0) >= LIMIT || advances.length >= LIMIT;

  return (
    <main className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:py-10">
      <div>
        <Link href={`/wages/contractors?org=${org}`} className="app-back">← {t("cl.title")}</Link>
        <PageHead
          eyebrow={t("pp.contractorEyebrow")}
          title={contractor.name}
          action={seesAmounts && <a href={`/wages/contractors?org=${org}#cl-record`} className="ax-btn ax-btn-primary ax-noprint">{t("cl.record")}</a>}
        />
      </div>
      {line && (
        <SummaryBar
          items={[
            { label: t("cl.days"), value: formatQuantity(Number(line.working_days)) },
            ...(seesAmounts
              ? [
                  { label: t("wg.col.earned"), value: money(line.earned_paise) },
                  { label: t("cl.paid"), value: money(line.paid_paise) },
                  { label: t("cl.balance"), value: money(line.balance_paise) }
                ]
              : [])
          ]}
        />
      )}
      {failed && <Notice kind="error">{t("common.loadFailed")}</Notice>}
      {!seesAmounts && <Notice kind="info">{t("money.hidden")}</Notice>}
      {seesAmounts && line && Number(line.no_rate_days) > 0 && <Notice kind="error">{t("cl.noRate", { n: line.no_rate_days })}</Notice>}

      <Tabs label={t("pp.tabs")} current={tab} tabs={TABS.map((x) => ({ id: x, label: t(`pp.tab.${x}`), href: `/wages/contractors/${id}?org=${org}&tab=${x}` }))} />

      {tab === "payments" && seesAmounts && (
        <Card title={t("cl.payments")} id="cp-payments">
          <p className="ax-empty mb-3">{t("cl.paidNote")}</p>
          {capped && <p className="ax-empty mb-3">{t("pp.capped", { n: LIMIT })}</p>}
          <DataTable<Paid>
            caption={t("cl.payments")}
            rows={paid}
            rowKey={(p) => p.id}
            minWidth={640}
            empty={t("pp.noPaid")}
            columns={[
              { key: "date", label: t("common.date"), render: (p) => dayLabel(p.date, lang) },
              { key: "to", label: t("ma.name"), render: (p) => p.to },
              { key: "site", label: t("common.site"), render: (p) => p.site },
              { key: "amount", label: t("cl.amount"), numeric: true, render: (p) => money(p.paise) },
              { key: "note", label: t("cl.note"), render: (p) => p.note },
              { key: "status", label: t("common.status"), render: (p) => (p.cancelled ? <StatusTag tone="muted">{t("cl.cancelled")}</StatusTag> : "") }
            ]}
          />
        </Card>
      )}

      {tab === "workers" && (
        <Card title={t("pp.tab.workers")} id="cp-workers">
          <DataTable<Member>
            caption={t("pp.tab.workers")}
            rows={members}
            rowKey={(w) => w.id}
            minWidth={480}
            empty={t("pp.noWorkers")}
            columns={[
              { key: "code", label: t("wk.f.code"), render: (w) => w.code },
              { key: "name", label: t("ma.name"), render: (w) => <Link href={`/workers/${w.id}?org=${org}`} className="underline">{w.full_name}</Link> },
              { key: "trade", label: t("wk.f.trade"), render: (w) => w.trade },
              { key: "status", label: t("common.status"), render: (w) => (w.status === "active" ? t("wk.active") : t("wk.inactive")) }
            ]}
          />
        </Card>
      )}

      {tab === "attendance" && (
        <MonthAttendance lang={lang} hidden={{ org, tab }} month={range.month} entries={days} siteName={siteName} workerName={workerName} />
      )}

      {tab === "details" && (
        <Card title={t("wk.details")} id="cp-details">
          <dl className="db-review">
            <div><dt className="ax-eyebrow">{t("ma.name")}</dt><dd>{contractor.name}</dd></div>
            <div><dt className="ax-eyebrow">{t("wk.f.phone")}</dt><dd>{contractor.phone ?? "—"}</dd></div>
          </dl>
        </Card>
      )}
    </main>
  );
}
