import { PendingButton } from "@/components/app/pending-button";
import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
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
import { PHOTO_URL_SECONDS } from "@/lib/cash/list";
import { t as tr, type Key, type Vars } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { messageFor } from "@/lib/messages";
import { readTab } from "@/lib/people/ledger";
import { isSiteRow, rows } from "@/lib/reports/rows";
import { shownQuantity } from "@/lib/subcontractors/subcontractors";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";
import {
  DAY_SELECT,
  FUEL_SELECT,
  STOCK_SELECT,
  sumStock,
  TABS,
  VEHICLE_SELECT,
  type DayLine,
  type FuelLine,
  type Stock,
  type VehicleRow
} from "@/lib/vehicles/vehicles";
import { formatPaise } from "@/lib/wages/summary";
import { cancelDay, cancelFuel, createVehicle } from "./actions";

// Vehicles, the days they worked and fuel (ADR-092, #480), under RLS, so it covers the sites the
// caller can see. Days and fuel are recorded on the phone; the office can cancel them.

const LIMIT = 500;

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await getLang(), "link.vehicles") };
}

export default async function VehiclesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const lang = await getLang();
  const t = (key: Key, vars?: Vars) => tr(lang, key, vars);
  const query = await searchParams;
  const org = query.org;
  if (typeof org !== "string" || !UUID.test(org)) redirect("/dashboard");

  const supabase = await supabaseServer();
  const {
    data: { user }
  } = await getAuthUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(`/vehicles?org=${org}`)}`);

  const [{ data: canManage }, { data: canView }, { data: canSee }, { data: on }] = await Promise.all([
    supabase.rpc("can_manage_sites", { p_org_id: org }),
    supabase.rpc("can_view_wages", { p_org_id: org }),
    supabase.rpc("can_see_amounts", { p_org_id: org }),
    supabase.rpc("module_enabled", { p_org_id: org, p_module: "vehicles" })
  ]);
  if (on !== true || (canManage !== true && canView !== true)) redirect("/dashboard");

  const tab = readTab(query.tab, TABS);
  const [vehicleRead, stockRead, siteRead, dayRead, fuelRead, partyRead] = await Promise.all([
    supabase.from("vehicle_summary").select(VEHICLE_SELECT).eq("org_id", org).order("name").limit(LIMIT),
    supabase.from("fuel_stock").select(STOCK_SELECT).eq("org_id", org),
    supabase.from("site_directory").select("id, name, status").eq("org_id", org).order("name"),
    tab === "days"
      ? supabase.from("vehicle_day_lines").select(DAY_SELECT).eq("org_id", org).order("work_date", { ascending: false }).order("created_at", { ascending: false }).limit(LIMIT)
      : { data: [], error: null },
    tab === "fuel"
      ? supabase.from("fuel_lines").select(FUEL_SELECT).eq("org_id", org).order("entry_date", { ascending: false }).order("created_at", { ascending: false }).limit(LIMIT)
      : { data: [], error: null },
    tab === "vehicles" && canManage === true
      ? supabase.from("parties").select("id, name").eq("org_id", org).order("name")
      : { data: [], error: null }
  ]);

  const vehicles = (vehicleRead.data ?? []) as VehicleRow[];
  const days = (dayRead.data ?? []) as DayLine[];
  const fuel = (fuelRead.data ?? []) as FuelLine[];
  const stock = (stockRead.data ?? []) as Stock[];
  const parties = (partyRead.data ?? []) as { id: string; name: string }[];
  const sites = rows(siteRead.data, isSiteRow);
  const openSites = sites.filter((s) => s.status !== "archived");
  const siteName = new Map(sites.map((s) => [s.id, s.name]));
  const rented = new Set(vehicles.filter((v) => v.ownership === "rented").map((v) => v.id));
  const total = sumStock(stock);
  const error = messageFor(query.error);

  // A purchase's bill photo is the party bill's money photo.
  const photosOf = new Map<string, string[]>();
  let photosFailed = false;
  const purchases = fuel.filter((f) => f.kind === "purchase").map((f) => f.id);
  if (purchases.length > 0) {
    const found = await supabase.from("money_photos").select("bill_id, storage_path").eq("org_id", org).in("bill_id", purchases).order("created_at");
    const list = (found.data ?? []) as { bill_id: string; storage_path: string }[];
    const signed = list.length > 0 ? await supabase.storage.from("money-photos").createSignedUrls(list.map((p) => p.storage_path), PHOTO_URL_SECONDS) : { data: [] };
    const urlOf = new Map((signed.data ?? []).flatMap((s) => (s.signedUrl && s.path ? [[s.path, s.signedUrl] as const] : [])));
    for (const p of list) {
      const url = urlOf.get(p.storage_path);
      if (url) photosOf.set(p.bill_id, [...(photosOf.get(p.bill_id) ?? []), url]);
      else photosFailed = true;
    }
    photosFailed ||= Boolean(found.error);
  }

  const money = (paise: number | null) => (paise === null ? "" : formatPaise(Number(paise)));
  const site = (siteId: string) => siteName.get(siteId) ?? "—";
  const litres = (n: number) => `${shownQuantity(n)} L`;
  const quantity = (n: number, unit: "day" | "hour") => `${shownQuantity(n)} ${t(`veh.unit.${unit}`)}`;
  const hidden = (values: Record<string, string>) =>
    Object.entries({ org_id: org, ...values }).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />);
  const input = (name: string, label: Key, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <label className="au-field-row">
      <span className="ax-eyebrow">{t(label)}</span>
      <input name={name} {...props} className={inputClass} />
    </label>
  );
  const select = (name: string, label: Key, options: readonly { value: string; label: string }[]) => (
    <label className="au-field-row">
      <span className="ax-eyebrow">{t(label)}</span>
      <select name={name} className={inputClass}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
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
  const cancelled = <StatusTag tone="muted">{t("cl.cancelled")}</StatusTag>;

  return (
    <main className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:py-10">
      <PageHead eyebrow={t("veh.eyebrow")} title={t("link.vehicles")} />
      {!stockRead.error && (
        <SummaryBar
          items={[
            { label: t("veh.in"), value: litres(total.in) },
            { label: t("veh.out"), value: litres(total.out) },
            { label: t("veh.stock"), value: litres(total.stock) }
          ]}
        />
      )}
      {error && <Notice kind="error">{error}</Notice>}
      {query.saved === "1" && !error && <Notice kind="info">{t("form.saved")}</Notice>}
      {(vehicleRead.error || stockRead.error || dayRead.error || fuelRead.error || partyRead.error) && <Notice kind="error">{t("common.loadFailed")}</Notice>}
      {canSee !== true && <Notice kind="info">{t("money.hidden")}</Notice>}
      {Math.max(vehicles.length, days.length, fuel.length) >= LIMIT && <Notice kind="info">{t("pp.capped", { n: LIMIT })}</Notice>}

      <Tabs label={t("pp.tabs")} current={tab} tabs={TABS.map((x) => ({ id: x, label: t(`veh.tab.${x}`), href: `/vehicles?org=${org}&tab=${x}` }))} />

      {tab === "vehicles" && (
        <Card title={t("veh.tab.vehicles")} id="veh-list">
          <DataTable<VehicleRow>
            caption={t("veh.tab.vehicles")}
            rows={vehicles}
            rowKey={(v) => v.id}
            minWidth={820}
            empty={t("veh.empty")}
            columns={[
              { key: "name", label: t("ma.name"), render: (v) => [v.name, v.number].filter(Boolean).join(" · ") },
              { key: "site", label: t("common.site"), render: (v) => site(v.site_id) },
              { key: "owner", label: t("veh.owner"), render: (v) => (v.ownership === "rented" ? (v.party_name ?? "—") : t("veh.own")) },
              ...(canSee === true
                ? [
                    { key: "rate", label: t("sc.rate"), numeric: true, render: (v: VehicleRow) => (v.rate_paise === null ? "" : `${formatPaise(Number(v.rate_paise))} / ${t(`veh.unit.${v.rate_unit}`)}`) },
                    { key: "cost", label: t("veh.cost"), numeric: true, render: (v: VehicleRow) => money(v.cost_paise) }
                  ]
                : []),
              { key: "worked", label: t("veh.worked"), numeric: true, render: (v) => quantity(v.worked, v.rate_unit) },
              { key: "fuel", label: t("veh.fuel"), numeric: true, render: (v) => litres(v.litres) },
              {
                key: "mileage",
                label: t("veh.mileage"),
                numeric: true,
                render: (v) => (v.mileage === null ? "—" : `${shownQuantity(v.mileage)} ${t(v.meter === "km" ? "veh.kmPerLitre" : "veh.litresPerHour")}`)
              }
            ]}
          />
          {canManage === true && openSites.length > 0 && (
            <form action={createVehicle} className="mt-4 grid max-w-md gap-3">
              {hidden({ vehicle_id: randomUUID() })}
              {input("name", "ma.name", { maxLength: 60, required: true })}
              {input("number", "veh.number", { maxLength: 20 })}
              {select("site_id", "common.site", openSites.map((s) => ({ value: s.id, label: s.name })))}
              {select("rate_unit", "veh.countBy", [{ value: "day", label: t("veh.byDay") }, { value: "hour", label: t("veh.byHour") }])}
              {select("meter", "veh.meter", [{ value: "km", label: t("veh.meterKm") }, { value: "hour", label: t("veh.meterHour") }])}
              {select("ownership", "veh.ownership", [{ value: "own", label: t("veh.own") }, { value: "rented", label: t("veh.rented") }])}
              {select("party_id", "veh.rentedFrom", [{ value: "", label: "—" }, ...parties.map((p) => ({ value: p.id, label: p.name }))])}
              {canSee === true && input("rate", "veh.rentedRate", { type: "number", min: "0.01", step: "0.01" })}
              <PendingButton className={buttonClass}>{t("veh.add")}</PendingButton>
            </form>
          )}
        </Card>
      )}

      {tab === "days" && (
        <Card title={t("veh.tab.days")} id="veh-days">
          <DataTable<DayLine>
            caption={t("veh.tab.days")}
            rows={days}
            rowKey={(d) => d.id}
            minWidth={720}
            empty={t("veh.noDays")}
            columns={[
              { key: "date", label: t("common.date"), render: (d) => dayLabel(d.work_date, lang) },
              { key: "vehicle", label: t("veh.vehicle"), render: (d) => d.name },
              { key: "site", label: t("common.site"), render: (d) => site(d.site_id) },
              { key: "quantity", label: t("veh.worked"), numeric: true, render: (d) => quantity(d.quantity, d.rate_unit) },
              { key: "meter", label: t("veh.meter"), numeric: true, render: (d) => (d.meter_reading === null ? "" : shownQuantity(d.meter_reading)) },
              ...(canSee === true ? [{ key: "amount", label: t("cl.amount"), numeric: true, render: (d: DayLine) => money(d.amount_paise) }] : []),
              { key: "note", label: t("cl.note"), render: (d) => d.note ?? "" },
              {
                key: "status",
                label: t("common.status"),
                // A rented day also cancels a party bill, which only the money roles may do.
                render: (d) =>
                  d.cancelled || d.reverses_id
                    ? cancelled
                    : rented.has(d.vehicle_id) && canView !== true
                      ? ""
                      : cancelBox(cancelDay, { entry_id: d.id, vehicle_id: d.vehicle_id, work_date: d.work_date, quantity: String(d.quantity) })
              }
            ]}
          />
        </Card>
      )}

      {tab === "fuel" && (
        <Card title={t("veh.tab.fuel")} id="veh-fuel">
          {photosFailed && <Notice kind="error">{t("pp.photosFailed")}</Notice>}
          {stock.length > 1 && (
            <DataTable<Stock>
              caption={t("veh.stockBySite")}
              rows={stock}
              rowKey={(s) => s.site_id}
              empty={t("veh.noFuel")}
              columns={[
                { key: "site", label: t("common.site"), render: (s) => site(s.site_id) },
                { key: "in", label: t("veh.in"), numeric: true, render: (s) => litres(s.in_litres) },
                { key: "out", label: t("veh.out"), numeric: true, render: (s) => litres(s.out_litres) },
                { key: "stock", label: t("veh.stock"), numeric: true, render: (s) => litres(s.stock_litres) }
              ]}
            />
          )}
          <DataTable<FuelLine>
            caption={t("veh.tab.fuel")}
            rows={fuel}
            rowKey={(f) => f.id}
            minWidth={760}
            empty={t("veh.noFuel")}
            columns={[
              { key: "date", label: t("common.date"), render: (f) => dayLabel(f.entry_date, lang) },
              { key: "site", label: t("common.site"), render: (f) => site(f.site_id) },
              { key: "kind", label: t("veh.kind"), render: (f) => t(`veh.kind.${f.kind}`) },
              { key: "who", label: t("veh.fromTo"), render: (f) => f.vehicle_name ?? f.party_name ?? "—" },
              { key: "litres", label: t("veh.litres"), numeric: true, render: (f) => litres(f.litres) },
              ...(canSee === true ? [{ key: "amount", label: t("cl.amount"), numeric: true, render: (f: FuelLine) => money(f.amount_paise) }] : []),
              { key: "note", label: t("cl.note"), render: (f) => f.note ?? "" },
              {
                key: "photos",
                label: t("sc.photos"),
                noPrint: true,
                render: (f) => (
                  <span className="ov-tags">
                    {(photosOf.get(f.id) ?? []).map((url, i) => (
                      <a key={url} href={url} target="_blank" rel="noreferrer" className="underline">{t("cash.photo", { n: i + 1 })}</a>
                    ))}
                  </span>
                )
              },
              {
                key: "status",
                label: t("common.status"),
                render: (f) => {
                  if (f.cancelled || f.reverses_id) return cancelled;
                  if (f.kind === "purchase" && canView !== true) return "";
                  return cancelBox(cancelFuel, {
                    entry_id: f.id,
                    site_id: f.site_id,
                    kind: f.kind,
                    entry_date: f.entry_date,
                    litres: String(f.litres),
                    ...(f.vehicle_id ? { vehicle_id: f.vehicle_id } : {}),
                    ...(f.party_id ? { party_id: f.party_id } : {})
                  });
                }
              }
            ]}
          />
        </Card>
      )}
    </main>
  );
}
