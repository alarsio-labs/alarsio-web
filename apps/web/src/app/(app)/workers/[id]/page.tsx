import { PendingButton } from "@/components/app/pending-button";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { formatDay, formatInstant, todayInIndia } from "@/lib/dates";
import { messageFor, noticeFor } from "@/lib/messages";
import { MAX_RATE, UUID, rateDateWindow } from "@/lib/workers/form";
import { Field, buttonClass, inputClass } from "@/components/form";
import { Button } from "@/components/app/button";
import { Card } from "@/components/app/card";
import { Notice } from "@/components/app/notice";
import { PageHead } from "@/components/app/page-head";
import { DataTable } from "@/components/app/data-table";
import { MonthAttendance, type DayEntry } from "@/components/app/month-attendance";
import { SummaryBar } from "@/components/app/summary-bar";
import { Tabs } from "@/components/app/tabs";
import { dayLabel } from "@/lib/app/dates";
import { monthRange, readTab, workerLedger, type WorkerMonth } from "@/lib/people/ledger";
import { formatPaise, formatQuantity } from "@/lib/wages/summary";
import { StatusTag } from "@/components/app/status-tag";
import { t as tr } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { Documents, type WorkerDocument } from "./documents";
import { addRate, anonymize, assignToSite, saveWorker, unassign } from "./actions";

type Worker = {
  id: string;
  code: string;
  full_name: string;
  father_name: string | null;
  phone: string | null;
  trade: string;
  pay_type: string;
  status: string;
  anonymized_at: string | null;
};
type Rate = { id: string; rate: number | string; effective_from: string };
type RosterRow = { assignment_id: string; site_id: string; assigned_at: string; unassigned_at: string | null };
type Site = { id: string; name: string; status: string };
type Advance = { id: string; site_id: string; paid_on: string; amount_paise: number; note: string | null; reverses_id: string | null };

const ADVANCE_LIMIT = 200;

function rows<T>(data: unknown, keys: string[]): T[] {
  if (!Array.isArray(data)) return [];
  return data.filter(
    (r): r is T => typeof r === "object" && r !== null && keys.every((k) => k in (r as Record<string, unknown>))
  );
}

const rupees = (v: number | string) => `₹${Number(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export async function generateMetadata() {
  return { title: tr(await getLang(), "wk.worker") };
}

export default async function WorkerPage({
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
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(`/workers/${id}?org=${org}`)}`);

  const [{ data: workerRow }, { data: canManage }, { data: canWages }, { data: canSee }, { data: isOwner }, { data: documentsOn }] = await Promise.all([
    supabase
      .from("workers")
      .select("id, code, full_name, father_name, phone, trade, pay_type, status, anonymized_at")
      .eq("id", id)
      .eq("org_id", org)
      .maybeSingle(),
    supabase.rpc("can_manage_sites", { p_org_id: org }),
    supabase.rpc("can_view_wages", { p_org_id: org }),
    supabase.rpc("can_see_amounts", { p_org_id: org }),
    supabase.rpc("is_org_owner", { p_org_id: org }),
    supabase.rpc("module_enabled", { p_org_id: org, p_module: "employee_documents" })
  ]);
  // Owners, project managers and accountants only. A supervisor can read a
  // worker at their site through RLS, but this page is not for them.
  if (canManage !== true && canWages !== true) redirect("/dashboard");
  if (!workerRow) redirect(`/workers?org=${org}`);
  const worker = workerRow as Worker;

  const none = Promise.resolve({ data: [] as unknown[], error: null });
  const [ratesRes, rosterRes, sitesRes] = await Promise.all([
    canWages === true
      ? supabase.from("worker_wage_rates").select("id, rate, effective_from").eq("worker_id", id).order("effective_from", { ascending: false })
      : none,
    // Site history is for managers. An accountant sees only sites they are
    // assigned to (has_site_access), so their list would be wrong, not empty.
    canManage === true
      ? supabase.from("worker_roster").select("assignment_id, site_id, assigned_at, unassigned_at").eq("worker_id", id).order("assigned_at", { ascending: false })
      : none,
    // Site names through Sites' published view (ADR-025), never the table.
    supabase.from("site_directory").select("id, name, status").eq("org_id", org).order("name")
  ]);

  const seesAmounts = canSee === true;
  // Owner only (ADR-095). With the add-on off the tab stays while there is something to delete.
  const documentsRes =
    isOwner === true
      ? await supabase.from("worker_documents").select("id, kind, last4, created_at").eq("worker_id", id)
      : { data: null, error: null };
  const documents: WorkerDocument[] = documentsRes.data ?? [];
  type Tab = "details" | "attendance" | "payments" | "ledger" | "documents";
  const tabs: Tab[] = [
    "details",
    "attendance",
    ...(canWages === true ? (["payments", "ledger"] as const) : []),
    ...(isOwner === true && (documentsOn === true || documents.length > 0 || documentsRes.error) ? (["documents"] as const) : [])
  ];
  const tab = readTab<Tab>(query.tab, tabs);
  const range = monthRange(query.month, todayInIndia());
  // RLS keeps each read to the sites the caller can see; worker_ledger() does the same itself.
  const [ledgerRes, daysRes, advancesRes] = await Promise.all([
    canWages === true ? supabase.rpc("worker_ledger", { p_org_id: org, p_worker_id: id }) : none,
    tab === "attendance"
      ? supabase
          .from("approved_attendance_days")
          .select("entry_id, site_id, worker_id, work_date, status, overtime_hours")
          .eq("org_id", org)
          .eq("worker_id", id)
          .gte("work_date", range.from)
          .lte("work_date", range.to)
          .order("work_date")
      : none,
    tab === "payments"
      ? supabase
          .from("worker_advance_lines")
          .select("id, site_id, paid_on, amount_paise, note, reverses_id")
          .eq("org_id", org)
          .eq("worker_id", id)
          .order("paid_on", { ascending: false })
          .order("id")
          .limit(ADVANCE_LIMIT)
      : none
  ]);
  const ledger = workerLedger((ledgerRes.data ?? []) as WorkerMonth[]);
  const advances = (advancesRes.data ?? []) as Advance[];
  const cancelled = new Set(advances.flatMap((a) => (a.reverses_id ? [a.reverses_id] : [])));
  const loadFailed = [ledgerRes, daysRes, advancesRes, documentsRes].some((r) => "error" in r && r.error);
  const money = (paise: number | null) => (paise === null ? "" : formatPaise(Number(paise)));

  // RLS already returns no rates to someone who may not see them.
  const rates = rows<Rate>(ratesRes.data, ["id", "rate", "effective_from"]);
  const roster = rows<RosterRow>(rosterRes.data, ["assignment_id", "site_id", "assigned_at"]);
  const openSite = roster.find((r) => !r.unassigned_at)?.site_id;
  const advanceHref = `/advances?org=${org}${openSite ? `&site=${openSite}` : ""}`;
  const sites = rows<Site>(sitesRes.data, ["id", "name", "status"]);
  const siteName = new Map(sites.map((s) => [s.id, s.name]));
  const openSites = new Set(roster.filter((r) => !r.unassigned_at).map((r) => r.site_id));
  const assignable = sites.filter((s) => s.status !== "archived" && !openSites.has(s.id));

  const manage = canManage === true && !worker.anonymized_at;
  const active = worker.status === "active" && !worker.anonymized_at;
  const error = messageFor(query.error);
  const window = rateDateWindow(todayInIndia());
  const notice = noticeFor(query.done);
  const hidden = (
    <>
      <input type="hidden" name="org_id" value={org} />
      <input type="hidden" name="worker_id" value={worker.id} />
    </>
  );

  return (
    <main className="mx-auto grid max-w-3xl gap-6 px-4 py-8 sm:py-10">
      <div>
        <Link href={`/workers?org=${org}`} className="app-back">← {t("link.workers")}</Link>
        <PageHead eyebrow={t("wk.eyebrow", { code: worker.code })} title={worker.full_name} />
        <p className="at-meta">
          <StatusTag tone={worker.status === "active" && !worker.anonymized_at ? "ink" : "muted"}>
            {worker.anonymized_at ? t("wk.detailsRemoved") : worker.status === "active" ? t("wk.active") : t("wk.inactive")}
          </StatusTag>
          <span>{worker.trade} · {worker.pay_type === "hourly" ? t("wk.pay.hourly") : t("wk.pay.daily")}</span>
        </p>
      </div>

      {canWages === true && !ledgerRes.error && (
        <SummaryBar
          items={[
            { label: t("cl.days"), value: formatQuantity(ledger.total.days) },
            ...(seesAmounts
              ? [
                  { label: t("wg.col.earned"), value: money(ledger.total.earned) },
                  { label: t("cl.paid"), value: money(ledger.total.paid) },
                  { label: t("cl.balance"), value: money(ledger.total.balance) }
                ]
              : [])
          ]}
        />
      )}
      {canWages === true && seesAmounts && (
        <div>
          <a href={advanceHref} className="ax-btn ax-btn-primary ax-noprint">{t("pp.giveAdvance")}</a>
        </div>
      )}

      {error && <Notice kind="error">{error}</Notice>}
      {notice && <Notice kind="info">{notice}</Notice>}
      {loadFailed && <Notice kind="error">{t("common.loadFailed")}</Notice>}
      {canWages === true && !seesAmounts && <Notice kind="info">{t("money.hidden")}</Notice>}
      {seesAmounts && ledger.total.noRate > 0 && <Notice kind="error">{t("cl.noRate", { n: ledger.total.noRate })}</Notice>}

      <Tabs
        label={t("pp.tabs")}
        current={tab}
        tabs={tabs.map((id) => ({
          id,
          label: t(id === "payments" ? "pp.tab.paymentsAdvances" : `pp.tab.${id}`),
          href: `/workers/${worker.id}?org=${org}&tab=${id}`
        }))}
      />

      {tab === "documents" && !documentsRes.error && (
        <Documents
          lang={lang}
          orgId={org}
          workerId={worker.id}
          documents={documents}
          canAdd={documentsOn === true && !worker.anonymized_at}
          enabled={documentsOn === true}
        />
      )}

      {tab === "attendance" && (
        <MonthAttendance lang={lang} hidden={{ org, tab }} month={range.month} entries={(daysRes.data ?? []) as DayEntry[]} siteName={siteName} />
      )}

      {tab === "payments" && seesAmounts && (
        <Card title={t("pp.tab.paymentsAdvances")} id="wk-paid">
          <p className="ax-empty mb-3">{t("pp.advancesOnly")}</p>
          {advances.length >= ADVANCE_LIMIT && <p className="ax-empty mb-3">{t("pp.capped", { n: ADVANCE_LIMIT })}</p>}
          <DataTable<Advance>
            caption={t("pp.tab.paymentsAdvances")}
            rows={advances}
            rowKey={(a) => a.id}
            minWidth={520}
            empty={t("pp.noPaid")}
            columns={[
              { key: "date", label: t("common.date"), render: (a) => dayLabel(a.paid_on, lang) },
              { key: "site", label: t("common.site"), render: (a) => siteName.get(a.site_id) ?? "—" },
              { key: "amount", label: t("cl.amount"), numeric: true, render: (a) => money(a.reverses_id ? -a.amount_paise : a.amount_paise) },
              { key: "note", label: t("cl.note"), render: (a) => a.note ?? "" },
              { key: "status", label: t("common.status"), render: (a) => (cancelled.has(a.id) || a.reverses_id ? <StatusTag tone="muted">{t("cl.cancelled")}</StatusTag> : "") }
            ]}
          />
        </Card>
      )}

      {tab === "ledger" && (
        <Card title={t("pp.tab.ledger")} id="wk-ledger">
          {seesAmounts && <p className="ax-empty mb-3">{t("pp.advancesOnly")}</p>}
          <DataTable<(typeof ledger.months)[number]>
            caption={t("pp.tab.ledger")}
            rows={ledger.months}
            rowKey={(m) => m.month}
            minWidth={seesAmounts ? 560 : 320}
            empty={t("pp.noLedger")}
            columns={[
              { key: "month", label: t("pp.month"), render: (m) => m.month.slice(0, 7) },
              { key: "days", label: t("cl.days"), numeric: true, render: (m) => formatQuantity(Number(m.working_days)) },
              ...(seesAmounts
                ? [
                    { key: "earned", label: t("wg.col.earned"), numeric: true, render: (m: (typeof ledger.months)[number]) => money(m.earned_paise) },
                    { key: "paid", label: t("cl.paid"), numeric: true, render: (m: (typeof ledger.months)[number]) => money(m.paid_paise) },
                    { key: "balance", label: t("cl.balance"), numeric: true, render: (m: (typeof ledger.months)[number]) => money(m.balance_paise) }
                  ]
                : [])
            ]}
          />
        </Card>
      )}

      {tab === "details" && manage && (
        <Card title={t("wk.details")} id="wk-details">
          <form action={saveWorker} className="max-w-md space-y-3">
            {hidden}
            <Field label={t("ma.name")}>
              <input name="full_name" required maxLength={120} defaultValue={worker.full_name} className={inputClass} />
            </Field>
            <Field label={t("wk.f.father")}>
              <input name="father_name" maxLength={120} defaultValue={worker.father_name ?? ""} className={inputClass} />
            </Field>
            <Field label={t("wk.f.trade")}>
              <input name="trade" required maxLength={60} defaultValue={worker.trade} className={inputClass} />
            </Field>
            <Field label={rates.length > 0 || canWages !== true || canSee !== true ? t("wk.payTypeFixed") : t("wk.f.payType")}>
              <select name="pay_type" defaultValue={worker.pay_type} className={inputClass}>
                <option value="daily">{t("wk.pay.daily")}</option>
                <option value="hourly">{t("wk.pay.hourly")}</option>
              </select>
            </Field>
            <Field label={t("wk.f.phone")}>
              <input name="phone" type="tel" required maxLength={20} defaultValue={worker.phone ?? ""} className={inputClass} />
            </Field>
            <Field label={t("common.status")}>
              <select name="status" defaultValue={worker.status} className={inputClass}>
                <option value="active">{t("wk.active")}</option>
                <option value="inactive">{t("wk.inactiveLong")}</option>
              </select>
            </Field>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="consent_attested" />
              {t("wk.consentUpdate")}
            </label>
            <PendingButton className={buttonClass}>{t("common.save")}</PendingButton>
          </form>
        </Card>
      )}

      {tab === "details" && !manage && (
        <Card title={t("wk.details")} id="wk-details">
          <dl className="db-review">
            <div><dt className="ax-eyebrow">{t("wk.f.code")}</dt><dd>{worker.code}</dd></div>
            <div><dt className="ax-eyebrow">{t("ma.name")}</dt><dd>{worker.full_name}</dd></div>
            <div><dt className="ax-eyebrow">{t("wk.f.phone")}</dt><dd>{worker.phone ?? "—"}</dd></div>
            <div><dt className="ax-eyebrow">{t("wk.f.trade")}</dt><dd>{worker.trade}</dd></div>
            <div><dt className="ax-eyebrow">{t("wk.f.payType")}</dt><dd>{worker.pay_type === "hourly" ? t("wk.pay.hourly") : t("wk.pay.daily")}</dd></div>
          </dl>
        </Card>
      )}

      {tab === "details" && canWages === true && (
        <Card title={t("wk.rate")} id="wk-rates">
          <p className="ax-empty">
            {t(worker.pay_type === "hourly" ? "wk.perHour" : "wk.perDay")}
          </p>
          {canSee !== true ? (
            <p className="mt-3 ax-empty">{t("money.hidden")}</p>
          ) : rates.length === 0 ? (
            <p className="mt-3 ax-empty">{t("wk.noRate")}</p>
          ) : (
            <ul className="ov-todo mt-3">
              {rates.map((r) => (
                <li key={r.id}>
                  <span className="font-semibold tabular-nums">{rupees(r.rate)}</span>
                  <span className="ax-empty">{t("wk.fromDay", { day: formatDay(r.effective_from, lang) })}</span>
                </li>
              ))}
            </ul>
          )}
          {!worker.anonymized_at && (
            <form action={addRate} className="mt-4 flex flex-wrap items-end gap-3">
              {hidden}
              <Field label={t("wk.newRate")}>
                <input name="rate" inputMode="decimal" required pattern="\d{1,7}(\.\d{1,2})?" title={t("wk.rateTitle", { max: MAX_RATE.toLocaleString("en-IN") })} className={inputClass} />
              </Field>
              <Field label={t("wk.startsOn")}>
                <input name="effective_from" type="date" required min={window.min} max={window.max} className={inputClass} />
              </Field>
              <Button type="submit">{t("wk.addRate")}</Button>
            </form>
          )}
        </Card>
      )}

      {tab === "details" && canManage === true && (
        <Card title={t("ma.sites")} id="wk-sites">
          {roster.length === 0 ? (
            <p className="ax-empty">{t("wk.noSites")}</p>
          ) : (
            <ul className="ov-todo">
              {roster.map((r) => (
                <li key={r.assignment_id}>
                  <span>
                    {siteName.get(r.site_id) ?? t("common.site")}{" "}
                    <span className="ax-empty">
                      · {formatInstant(r.assigned_at, lang)}{r.unassigned_at ? ` – ${formatInstant(r.unassigned_at, lang)}` : ` – ${t("wk.now")}`}
                    </span>
                  </span>
                  {manage && !r.unassigned_at && (
                    <form action={unassign}>
                      {hidden}
                      <input type="hidden" name="assignment_id" value={r.assignment_id} />
                      <Button type="submit" variant="secondary" aria-label={t("wk.removeFrom", { site: siteName.get(r.site_id) ?? t("common.site") })}>{t("wk.remove")}</Button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          )}
          {manage && active && assignable.length > 0 && (
            <form action={assignToSite} className="mt-4 flex flex-wrap items-end gap-3">
              {hidden}
              <Field label={t("wk.addToSite")}>
                <select name="site_id" className={inputClass}>
                  {assignable.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </Field>
              <Button type="submit">{t("wk.assign")}</Button>
            </form>
          )}
        </Card>
      )}

      {tab === "details" && manage && (
        // A destructive action keeps its confirm step and the ordinary buttons: there is no red button.
        <Card title={t("wk.erase")} id="wk-remove">
          <Notice kind="error">{t("wk.irreversible")}</Notice>
          <p className="mt-3">
            {t("wk.eraseBody")}
          </p>
          <form action={anonymize} className="mt-3 space-y-3">
            {hidden}
            <label>
              <input type="checkbox" name="confirm" value="yes" required /> {t("wk.understand")}
            </label>
            <div><Button type="submit" variant="secondary">{t("wk.erase")}</Button></div>
          </form>
        </Card>
      )}
    </main>
  );
}
