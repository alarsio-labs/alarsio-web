import { PendingButton } from "@/components/app/pending-button";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";
import { messageFor } from "@/lib/messages";
import { siteFilter } from "@/lib/sites/filter";
import { matchesText, searchTerm } from "@/lib/app/search";
import { siteStatusLabel, t as tr } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { buttonClass, inputClass } from "@/components/form";
import { SearchForm } from "@/components/app/search-form";
import { Card } from "@/components/app/card";
import { DataTable } from "@/components/app/data-table";
import { Notice } from "@/components/app/notice";
import { PageHead } from "@/components/app/page-head";
import { StatusTag } from "@/components/app/status-tag";
import { isSiteRow, rows } from "@/lib/reports/rows";
import { MATERIAL_UNITS, unitLabel } from "@/lib/materials/units";
import {
  formatQty,
  movementDelta,
  toAlertRow,
  toBalanceRow,
  toMovementRow,
  type AlertRow,
  type BalanceRow,
  type MovementRow
} from "@/lib/materials/stock";
import { toRequestRow, type RequestRow, REQUEST_SELECT } from "@/lib/materials/requests";
import { requestPhotoUrls } from "@/lib/materials/photo-urls";
import { createMaterial, updateMaterial } from "./actions";
import { Requests } from "./requests";
import { VOUCHER_SELECT, Vouchers, type VoucherRow } from "./vouchers";
import { groupByParent } from "@/lib/materials/vouchers";

const LIMIT = 500;
const MOVEMENT_LIMIT = 100;
const VOUCHER_LIMIT = 100;

// Both ask for action, so both are red-deep tags (lib/app/status.ts).
const ALERT_TEXT = { negative: "Below zero", low: "Low stock" } as const;

function many<T>(data: unknown, convert: (v: unknown) => T | null): { items: T[]; dropped: number } {
  if (!Array.isArray(data)) return { items: [], dropped: 0 };
  const items = data.map(convert).filter((v): v is T => v !== null);
  return { items, dropped: data.length - items.length };
}

export async function generateMetadata() {
  return { title: tr(await getLang(), "link.materials") };
}

export default async function MaterialsPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const lang = await getLang();
  const t = (key: Parameters<typeof tr>[1], vars?: Parameters<typeof tr>[2]) => tr(lang, key, vars);
  const params = await searchParams;
  const org = params.org;
  if (typeof org !== "string" || !UUID.test(org)) redirect("/dashboard");
  const siteParam = siteFilter(params.site);
  const q = searchTerm(params.q);

  const supabase = await supabaseServer();
  const {
    data: { user }
  } = await getAuthUser();
  if (!user) {
    const next = `/materials?org=${org}${siteParam ? `&site=${siteParam}` : ""}`;
    redirect(`/sign-in?next=${encodeURIComponent(next)}`);
  }

  // Defining materials is can_manage_sites (owner, project manager), the same
  // predicate the materials policies use. RLS filters every read either way.
  let balancesQuery = supabase
    .from("material_balances")
    .select("material_id, site_id, name, unit, low_stock_threshold, balance, transaction_count, last_movement_on")
    .eq("org_id", org)
    .order("name")
    .limit(LIMIT);
  let alertsQuery = supabase
    .from("material_alerts")
    .select("material_id, site_id, name, unit, balance, low_stock_threshold, alert")
    .eq("org_id", org)
    .order("name")
    .limit(LIMIT);
  if (siteParam) {
    balancesQuery = balancesQuery.eq("site_id", siteParam);
    alertsQuery = alertsQuery.eq("site_id", siteParam);
  }

  // Requests are read for one site at a time (ADR-063), and only while the owner has the module on (ADR-092).
  const { data: requestsOn } = siteParam
    ? await supabase.rpc("module_enabled", { p_org_id: org, p_module: "material_requests" })
    : { data: false };
  const requestSite = requestsOn === true ? siteParam : null;

  // Site names through Sites' published view, not its table.
  const [
    { data: orgRow },
    { data: canManage },
    { data: siteData },
    { data: balanceData },
    { data: alertData },
    { data: requestData },
    { data: canReview },
    { data: movementData }
  ] = await Promise.all([
    supabase.from("organizations").select("name").eq("id", org).maybeSingle(),
    supabase.rpc("can_manage_sites", { p_org_id: org }),
    supabase.from("site_directory").select("id, name, status").eq("org_id", org).order("name"),
    siteParam ? balancesQuery : Promise.resolve({ data: [] }),
    alertsQuery,
    requestSite
      ? supabase
          .from("material_requests")
          .select(REQUEST_SELECT)
          .eq("site_id", requestSite)
          .order("requested_at", { ascending: false })
          .limit(LIMIT)
      : Promise.resolve({ data: [] }),
    requestSite ? supabase.rpc("can_review_site", { p_site_id: requestSite }) : Promise.resolve({ data: false }),
    // The ledger is read-only here: supervisors record it on the phone (ADR-017).
    siteParam
      ? supabase
          .from("material_transactions")
          .select("id, material_id, kind, quantity, reason, occurred_on")
          .eq("site_id", siteParam)
          .order("occurred_on", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(MOVEMENT_LIMIT)
      : Promise.resolve({ data: [] })
  ]);
  if (!orgRow || canManage !== true) redirect("/dashboard");

  // Sub-items and vouchers (#477), on a site page only. A failed read (before the migrations are
  // pushed) leaves the list ungrouped and the vouchers card out.
  const extras = siteParam
    ? await Promise.all([
        supabase.from("materials").select("id, parent_id").eq("site_id", siteParam).not("parent_id", "is", null).limit(LIMIT),
        supabase.from("material_vouchers").select(VOUCHER_SELECT).or(`site_id.eq.${siteParam},to_site_id.eq.${siteParam}`).order("voucher_no", { ascending: false }).limit(VOUCHER_LIMIT),
        supabase.from("parties").select("id, name").eq("org_id", org).order("name").limit(LIMIT),
        supabase.from("material_balances").select("material_id, site_id, name, unit, low_stock_threshold, balance, transaction_count, last_movement_on").eq("org_id", org).order("name").limit(LIMIT),
        supabase.rpc("can_review_site", { p_site_id: siteParam })
      ])
    : null;
  const [parentRes, voucherRes, partyRes, orgBalanceRes, sendRes] = extras ?? [];
  const parentOf = new Map((parentRes?.data ?? []).map((m) => [m.id, m.parent_id ?? ""]));

  const sites = rows(siteData, isSiteRow);
  const siteName = new Map(sites.map((s) => [s.id, s.name]));
  const site = siteParam ? sites.find((s) => s.id === siteParam) : undefined;
  if (siteParam && !site) redirect(`/materials?org=${org}`);

  const balances = many<BalanceRow>(balanceData, toBalanceRow);
  const alerts = many<AlertRow>(alertData, toAlertRow);
  const requests = many<RequestRow>(requestData, toRequestRow);
  const movements = many<MovementRow>(movementData, toMovementRow);
  const photoUrls = await requestPhotoUrls(supabase, requests.items.map((r) => r.photo));
  const materialOf = new Map(balances.items.map((b) => [b.material_id, { name: b.name, unit: b.unit }]));
  // The material_alerts view decides what is low or below zero; a row is marked from it.
  const alertOf = new Map(alerts.items.map((a) => [a.material_id, a.alert]));
  const shownBalances = groupByParent(balances.items.filter((b) => matchesText(q, b.name)), parentOf);
  const shownMovements = movements.items.filter((m) => matchesText(q, materialOf.get(m.material_id)?.name, m.reason, t(`ma.kind.${m.kind}`)));
  const error = messageFor(params.error);
  const saved = params.saved === "1";

  return (
    <main className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:py-10">
      <div>
        {site && <Link href={`/materials?org=${org}`} className="app-back">← {t("att.allSites")}</Link>}
        <PageHead eyebrow={site ? t("ma.eyebrowSite", { org: orgRow.name }) : orgRow.name} title={site ? site.name : t("link.materials")} />
      </div>

      {error && <Notice kind="error">{error}</Notice>}
      {saved && !error && <Notice kind="info">{t("form.saved")}</Notice>}
      {(balances.dropped > 0 || alerts.dropped > 0 || requests.dropped > 0 || movements.dropped > 0) && (
        <Notice kind="error">{t("ma.dropped")}</Notice>
      )}

      <Card title={site ? t("ma.alerts.site") : t("ma.alerts.all")} id="ma-alerts">
        <DataTable<AlertRow>
          caption={t("ma.alerts.caption")}
          rows={alerts.items}
          rowKey={(a) => a.material_id}
          minWidth={site ? 420 : 560}
          alertRow={() => true}
          empty={t("ma.alerts.empty")}
          columns={[
            { key: "name", label: t("ma.col.material"), render: (a) => a.name },
            ...(site
              ? []
              : [{
                  key: "site",
                  label: t("common.site"),
                  render: (a: AlertRow) => <Link href={`/materials?org=${org}&site=${a.site_id}`} className="underline">{siteName.get(a.site_id) ?? t("common.site")}</Link>
                }]),
            { key: "balance", label: t("ma.col.balance"), numeric: true, render: (a) => `${formatQty(a.balance)} ${a.unit}` },
            { key: "state", label: t("ma.col.state"), render: (a) => <StatusTag tone="action">{ALERT_TEXT[a.alert]}</StatusTag> }
          ]}
        />
      </Card>

      {!site ? (
        <Card title={t("ma.sites")} id="ma-sites">
          <DataTable
            caption={t("ma.sites")}
            rows={sites}
            rowKey={(s) => s.id}
            minWidth={360}
            empty={t("ma.noSites")}
            columns={[
              { key: "name", label: t("common.site"), render: (s) => <Link href={`/materials?org=${org}&site=${s.id}`} className="underline">{s.name}</Link> },
              { key: "status", label: t("common.status"), render: (s) => <StatusTag tone={s.status === "active" || s.status === "completed" ? "ink" : "muted"}>{siteStatusLabel(lang, s.status)}</StatusTag> }
            ]}
          />
        </Card>
      ) : (
        <>
          {site.status === "archived" && (
            <Notice kind="info">{t("ma.archived")}</Notice>
          )}

          <Card title={q ? t("ma.matching", { n: shownBalances.length }) : t("ma.materialsN", { n: balances.items.length })} id="ma-materials">
            <p className="ax-empty mb-3">
              {t("ma.balancesHint")}
            </p>
            <SearchForm hidden={{ org, site: site.id }} q={q} label={t("ma.search")} clearHref={`/materials?org=${org}&site=${site.id}`} />
            <DataTable<BalanceRow>
              caption={t("ma.caption.materials")}
              rows={shownBalances}
              rowKey={(m) => m.material_id}
              minWidth={720}
              alertRow={(m) => alertOf.has(m.material_id)}
              empty={q ? t("ma.empty.search") : t("ma.empty.none")}
              columns={[
                { key: "name", label: t("ma.col.material"), render: (m) => (parentOf.has(m.material_id) ? <span className="pl-4">↳ {m.name}</span> : m.name) },
                {
                  key: "balance",
                  label: t("ma.col.balance"),
                  numeric: true,
                  render: (m) => {
                    const state = alertOf.get(m.material_id) ?? "ok";
                    return (
                      <span className="ov-tags justify-end">
                        {formatQty(m.balance)} {m.unit}
                        {state !== "ok" && <StatusTag tone="action">{ALERT_TEXT[state]}</StatusTag>}
                      </span>
                    );
                  }
                },
                { key: "low", label: t("ma.col.low"), numeric: true, render: (m) => (m.low_stock_threshold === null ? t("ma.noAlert") : `${formatQty(m.low_stock_threshold)} ${m.unit}`) },
                { key: "last", label: t("ma.col.last"), render: (m) => m.last_movement_on ?? t("ma.noneYet") },
                {
                  key: "edit",
                  label: t("ma.col.edit"),
                  render: (m) => (
                    <details>
                      <summary className="ax-btn ax-btn-secondary ax-btn-sm list-none">{t("ma.col.edit")}</summary>
                      <form action={updateMaterial} className="mt-2 grid min-w-56 gap-2">
                        <input type="hidden" name="org_id" value={org} />
                        <input type="hidden" name="site_id" value={m.site_id} />
                        <input type="hidden" name="material_id" value={m.material_id} />
                        <label className="au-field-row">
                          <span className="ax-eyebrow">{t("ma.name")}</span>
                          <input name="name" defaultValue={m.name} required maxLength={120} className={inputClass} />
                        </label>
                        <label className="au-field-row">
                          <span className="ax-eyebrow">{t("ma.lowLevel", { unit: m.unit })}</span>
                          <input
                            name="threshold"
                            defaultValue={m.low_stock_threshold === null ? "" : String(m.low_stock_threshold)}
                            inputMode="decimal"
                            placeholder={t("ma.noAlert")}
                            className={inputClass}
                          />
                        </label>
                        <PendingButton className={buttonClass}>{t("common.save")}</PendingButton>
                      </form>
                    </details>
                  )
                }
              ]}
            />
            {balances.items.length >= LIMIT && <p className="mt-2 ax-empty">{t("ma.limitMaterials", { n: LIMIT })}</p>}
          </Card>

          <Card title={t("ma.movements")} id="ma-movements">
            <DataTable<MovementRow>
              caption={t("ma.caption.movements")}
              rows={shownMovements}
              rowKey={(m) => m.id}
              minWidth={560}
              empty={q ? t("ma.empty.moveSearch") : t("ma.empty.move")}
              columns={[
                { key: "date", label: t("common.date"), render: (m) => m.occurred_on },
                { key: "material", label: t("ma.col.material"), render: (m) => materialOf.get(m.material_id)?.name ?? t("ma.col.material") },
                { key: "kind", label: t("ma.col.type"), render: (m) => t(`ma.kind.${m.kind}`) },
                {
                  key: "qty",
                  label: t("ma.col.change"),
                  numeric: true,
                  render: (m) => {
                    const delta = movementDelta(m);
                    return `${delta > 0 ? "+" : ""}${formatQty(delta)} ${materialOf.get(m.material_id)?.unit ?? ""}`.trim();
                  }
                },
                { key: "reason", label: t("ma.col.reason"), render: (m) => m.reason ?? "" }
              ]}
            />
            {movements.items.length >= MOVEMENT_LIMIT && <p className="mt-2 ax-empty">{t("ma.limitMoves", { n: MOVEMENT_LIMIT })}</p>}
          </Card>

          {voucherRes && !voucherRes.error && (
            <Vouchers
              lang={lang}
              org={org}
              site={site.id}
              vouchers={(voucherRes.data ?? []) as VoucherRow[]}
              materials={many<BalanceRow>(orgBalanceRes?.data, toBalanceRow).items}
              parties={partyRes?.data ?? []}
              siteName={siteName}
              canSend={sendRes?.data === true}
            />
          )}

          {requestSite && (
            <Requests lang={lang} org={org} rows={requests.items} materials={materialOf} canReview={() => canReview === true} photoUrls={photoUrls} />
          )}

          <Card title={t("ma.add")} id="ma-add">
            <form action={createMaterial} className="grid max-w-md gap-3">
              <input type="hidden" name="org_id" value={org} />
              <input type="hidden" name="site_id" value={site.id} />
              <label className="au-field-row">
                <span className="ax-eyebrow">{t("ma.name")}</span>
                <input name="name" required maxLength={120} className={inputClass} />
              </label>
              <label className="au-field-row">
                <span className="ax-eyebrow">{t("ma.unit")}</span>
                <select name="unit" required defaultValue="" className={inputClass}>
                  <option value="" disabled>{t("ma.chooseUnit")}</option>
                  {MATERIAL_UNITS.map((u) => <option key={u} value={u}>{unitLabel(u, lang)}</option>)}
                </select>
              </label>
              <label className="au-field-row">
                <span className="ax-eyebrow">{t("ma.under")}</span>
                <select name="parent_id" defaultValue="" className={inputClass}>
                  <option value="">{t("ma.underNone")}</option>
                  {balances.items.filter((m) => !parentOf.has(m.material_id)).map((m) => <option key={m.material_id} value={m.material_id}>{m.name}</option>)}
                </select>
              </label>
              <label className="au-field-row">
                <span className="ax-eyebrow">{t("ma.lowOptional")}</span>
                <input name="threshold" inputMode="decimal" placeholder={t("ma.noAlert")} className={inputClass} />
              </label>
              <PendingButton className={buttonClass}>{t("ma.addBtn")}</PendingButton>
            </form>
          </Card>
        </>
      )}
    </main>
  );
}
