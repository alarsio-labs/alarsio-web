import { PendingButton } from "@/components/app/pending-button";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { messageFor, noticeFor } from "@/lib/messages";
import { UUID } from "@/lib/uuid";
import { searchTerm } from "@/lib/app/search";
import { t as tr } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { statusFilter } from "@/lib/workers/form";
import { siteFilter } from "@/lib/sites/filter";
import { Field, buttonClass, inputClass } from "@/components/form";
import { ButtonLink } from "@/components/app/button";
import { Card } from "@/components/app/card";
import { DataTable } from "@/components/app/data-table";
import { Notice } from "@/components/app/notice";
import { PageHead } from "@/components/app/page-head";
import { StatusTag } from "@/components/app/status-tag";
import { ImportPanel } from "./import-panel";
import { PastePanel } from "./paste-panel";
import { addWorker } from "./actions";
import { moveToContractor, saveContractor } from "./contractor-actions";

const PAGE = 200;

type WorkerRow = {
  id: string;
  code: string;
  full_name: string;
  trade: string;
  pay_type: string;
  status: string;
  phone: string | null;
  anonymized_at: string | null;
};

function isWorkerRow(r: unknown): r is WorkerRow {
  if (typeof r !== "object" || r === null) return false;
  const o = r as Record<string, unknown>;
  return (
    ["id", "code", "full_name", "trade", "pay_type", "status"].every((k) => typeof o[k] === "string") &&
    (o.phone === null || typeof o.phone === "string") &&
    (o.anonymized_at === null || typeof o.anonymized_at === "string")
  );
}

export async function generateMetadata() {
  return { title: tr(await getLang(), "link.workers") };
}

export default async function WorkersPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const lang = await getLang();
  const t = (key: Parameters<typeof tr>[1], vars?: Parameters<typeof tr>[2]) => tr(lang, key, vars);
  const params = await searchParams;
  const org = params.org;
  if (typeof org !== "string" || !UUID.test(org)) redirect("/dashboard");
  const pageNo = Math.max(1, Math.min(1000, Number.parseInt(typeof params.page === "string" ? params.page : "1", 10) || 1));
  const from = (pageNo - 1) * PAGE;
  const q = searchTerm(params.q);
  const status = statusFilter(params.status);
  const siteId = siteFilter(params.site);
  const qs = (siteId ? `&site=${siteId}` : "") + (q ? `&q=${encodeURIComponent(q)}` : "") + (status ? `&status=${status}` : "");
  const filtered = q || status;

  const supabase = await supabaseServer();
  const {
    data: { user }
  } = await getAuthUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(`/workers?org=${org}${siteId ? `&site=${siteId}` : ""}`)}`);

  // Workers on a site come through Workforce's roster view, then the list is cut to their ids.
  // A site the caller cannot see (RLS on site_directory) drops the filter.
  const [{ data: siteRow }, { data: rosterData }] = siteId
    ? await Promise.all([
        supabase.from("site_directory").select("name").eq("id", siteId).eq("org_id", org).maybeSingle(),
        supabase.from("worker_roster").select("worker_id").eq("org_id", org).eq("site_id", siteId).is("unassigned_at", null)
      ])
    : [{ data: null }, { data: null }];
  if (siteId && !siteRow) redirect(`/workers?org=${org}`);
  const siteWorkerIds = Array.isArray(rosterData) ? rosterData.map((r) => r.worker_id).filter((v): v is string => typeof v === "string") : null;

  let workerList = supabase
    .from("workers")
    .select("id, code, full_name, trade, pay_type, status, phone, anonymized_at", { count: "exact" })
    .eq("org_id", org)
    .match(status ? { status } : {});
  // searchTerm() leaves only letters, digits, space, - and +, so q is safe inside the filter.
  if (q) workerList = workerList.or(`code.ilike.%${q}%,full_name.ilike.%${q}%,trade.ilike.%${q}%`);
  if (siteId) workerList = workerList.in("id", siteWorkerIds ?? []);

  // Owners and project managers manage workers (can_manage_sites); an
  // accountant reads them to pay them (can_view_wages, ADR-011 W10).
  // RLS filters the list either way.
  const [{ data: orgRow }, { data: canManage }, { data: canWages }, { data: workers, count }] = await Promise.all([
    supabase.from("organizations").select("name").eq("id", org).maybeSingle(),
    supabase.rpc("can_manage_sites", { p_org_id: org }),
    supabase.rpc("can_view_wages", { p_org_id: org }),
    // Sort numeric worker codes across all matches before taking the page.
    workerList.order("worker_code_sort_key").order("code").range(from, from + PAGE - 1)
  ]);
  if (!orgRow || (canManage !== true && canWages !== true)) redirect("/dashboard");

  const rows = Array.isArray(workers) ? workers.filter(isWorkerRow) : [];

  // Read apart from the list, so the page still works before the database has contractors:
  // an error hides every contractor control (ADR-091).
  const [{ data: gangData, error: gangError }, { data: memberData }] = await Promise.all([
    supabase.from("labour_contractors").select("id, name, phone").eq("org_id", org).order("name"),
    supabase.from("workers").select("id, contractor_id").in("id", rows.map((w) => w.id))
  ]);
  const gangs = gangError ? null : (gangData ?? []);
  const gangNames = new Map((gangs ?? []).map((g) => [g.id, g.name]));
  const gangOf = new Map((memberData ?? []).map((w) => [w.id, w.contractor_id]));
  const canMove = canManage === true && gangs !== null && gangs.length > 0;
  const total = typeof count === "number" ? count : rows.length;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const error = messageFor(params.error);
  const done = noticeFor(params.done);

  return (
    <main className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:py-10">
      <PageHead eyebrow={siteRow ? `${orgRow.name} · ${siteRow.name}` : orgRow.name} title={t("link.workers")} />
      {siteId && (
        <>
          <p className="ax-empty">
            {t("wk.onSite", { site: siteRow?.name ?? "" })} <Link href={`/workers?org=${org}`} className="underline">{t("wk.showAll")}</Link>
          </p>
        </>
      )}

      {error && <Notice kind="error">{error}</Notice>}
      {done && <Notice kind="info">{done}</Notice>}

      {canManage === true && (
        <div className="ov-columns">
          <Card title={t("wk.add")} id="wk-add">
            <form action={addWorker} className="space-y-3">
              <input type="hidden" name="org_id" value={org} />
              <Field label={t("ma.name")}>
                <input name="full_name" required maxLength={120} className={inputClass} />
              </Field>
              <Field label={t("wk.f.father")}>
                <input name="father_name" maxLength={120} className={inputClass} />
              </Field>
              <Field label={t("wk.f.trade")}>
                <input name="trade" required maxLength={60} placeholder={t("wk.tradeHint")} className={inputClass} />
              </Field>
              <Field label={t("wk.f.payType")}>
                <select name="pay_type" defaultValue="daily" className={inputClass}>
                  <option value="daily">{t("wk.pay.daily")}</option>
                  <option value="hourly">{t("wk.pay.hourly")}</option>
                </select>
              </Field>
              <Field label={t("wk.f.phone")}>
                <input name="phone" type="tel" required maxLength={20} placeholder="98765 43210" className={inputClass} />
              </Field>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" name="consent_attested" required />
                {t("wk.consent")}
              </label>
              <PendingButton className={buttonClass}>{t("wk.addBtn")}</PendingButton>
            </form>
          </Card>
          <Card title={t("wk.import")} id="wk-import">
            <div className="space-y-6">
              <PastePanel orgId={org} />
              <div className="space-y-4 border-t border-neutral-200 pt-4">
                <p className="text-sm font-medium">{t("wk.paste.fileHeading")}</p>
                <ImportPanel orgId={org} />
              </div>
            </div>
          </Card>
        </div>
      )}

      <Card title={filtered ? t("wk.matching", { n: total }) : t("wk.count", { n: total })} id="wk-list">
        <form action="/workers" className="mb-4 flex flex-wrap items-end gap-3">
          <input type="hidden" name="org" value={org} />
          {siteId && <input type="hidden" name="site" value={siteId} />}
          <Field label={t("wk.searchBy")}>
            <input name="q" type="search" defaultValue={q} maxLength={40} className={inputClass} />
          </Field>
          <Field label={t("common.status")}>
            <select name="status" defaultValue={status} className={inputClass}>
              <option value="">{t("common.all")}</option>
              <option value="active">{t("wk.active")}</option>
              <option value="inactive">{t("wk.inactive")}</option>
            </select>
          </Field>
          <button type="submit" className={buttonClass}>{t("common.search")}</button>
          {filtered && <ButtonLink href={`/workers?org=${org}${siteId ? `&site=${siteId}` : ""}`} variant="secondary">{t("wk.clear")}</ButtonLink>}
        </form>
        <DataTable<WorkerRow>
          caption={t("link.workers")}
          rows={rows}
          rowKey={(w) => w.id}
          minWidth={600}
          empty={filtered ? t("wk.empty.search") : t("wk.empty.none")}
          columns={[
            { key: "code", label: t("wk.f.code"), render: (w) => w.code },
            { key: "name", label: t("ma.name"), render: (w) => <Link href={`/workers/${w.id}?org=${org}`} className="underline">{w.full_name}</Link> },
            { key: "trade", label: t("wk.f.trade"), render: (w) => w.trade },
            ...(gangs && gangs.length > 0
              ? [
                  {
                    key: "gang",
                    label: t("wk.gang.col"),
                    render: (w: WorkerRow) => {
                      const name = gangNames.get(gangOf.get(w.id) ?? "") ?? "—";
                      if (!canMove || w.anonymized_at) return name;
                      return (
                        <label className="flex items-center gap-2">
                          <input type="checkbox" name="worker_id" value={w.id} form="wk-gang" aria-label={t("wk.gang.tick", { name: w.full_name })} />
                          {name}
                        </label>
                      );
                    }
                  }
                ]
              : []),
            { key: "pay", label: t("wk.col.pay"), render: (w) => (w.pay_type === "hourly" ? t("wk.pay.hourly") : t("wk.pay.daily")) },
            // An old worker with no phone is asked for one on the next edit; an anonymized one never has it.
            { key: "phone", label: t("wk.f.phone"), render: (w) => w.phone ?? (w.status === "active" ? <StatusTag tone="attention">{t("wk.missing")}</StatusTag> : "—") },
            { key: "status", label: t("common.status"), render: (w) => <StatusTag tone={w.status === "active" && !w.anonymized_at ? "ink" : "muted"}>{w.anonymized_at ? t("wk.removed") : w.status === "active" ? t("wk.active") : t("wk.inactive")}</StatusTag> }
          ]}
        />
        {canMove && rows.length > 0 && (
          <form id="wk-gang" action={moveToContractor} className="mt-4 flex flex-wrap items-end gap-3">
            <input type="hidden" name="org_id" value={org} />
            <Field label={t("wk.gang.moveTo")}>
              <select name="contractor_id" className={inputClass}>
                {gangs.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
                <option value="">{t("wk.gang.none")}</option>
              </select>
            </Field>
            <PendingButton className={buttonClass}>{t("wk.gang.move")}</PendingButton>
          </form>
        )}
        {pages > 1 && (
          <nav className="mt-4 flex flex-wrap items-center gap-3" aria-label={t("wk.pages")}>
            {pageNo > 1 && <ButtonLink href={`/workers?org=${org}${qs}&page=${pageNo - 1}`} variant="secondary">{t("wk.prev")}</ButtonLink>}
            <span className="ax-empty">{t("wk.pageOf", { n: pageNo, total: pages })}</span>
            {pageNo < pages && <ButtonLink href={`/workers?org=${org}${qs}&page=${pageNo + 1}`} variant="secondary">{t("wk.next")}</ButtonLink>}
          </nav>
        )}
      </Card>

      {canManage === true && gangs !== null && (
        <Card title={t("wk.gang.title")} id="wk-gangs">
          <div className="space-y-3">
            {[...gangs, null].map((g) => (
              <form key={g?.id ?? "new"} action={saveContractor} className="flex flex-wrap items-end gap-3">
                <input type="hidden" name="org_id" value={org} />
                {g && <input type="hidden" name="id" value={g.id} />}
                <Field label={t("wk.gang.name")}>
                  <input name="name" required maxLength={100} defaultValue={g?.name ?? ""} className={inputClass} />
                </Field>
                <Field label={t("wk.gang.phone")}>
                  <input name="phone" type="tel" maxLength={20} defaultValue={g?.phone ?? ""} className={inputClass} />
                </Field>
                <PendingButton className={buttonClass}>{g ? t("wk.gang.save") : t("wk.gang.add")}</PendingButton>
                {g && canWages === true && <Link href={`/wages/contractors/${g.id}?org=${org}`} className="underline">{t("pp.view")}</Link>}
              </form>
            ))}
          </div>
        </Card>
      )}
    </main>
  );
}
