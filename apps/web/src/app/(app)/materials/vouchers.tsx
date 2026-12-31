import { PendingButton } from "@/components/app/pending-button";
import { randomUUID } from "node:crypto";
import { t as tr, type Lang } from "@/lib/i18n";
import { buttonClass, inputClass } from "@/components/form";
import { Card } from "@/components/app/card";
import { DataTable } from "@/components/app/data-table";
import { istToday } from "@/lib/attendance/time";
import { formatQty, type BalanceRow } from "@/lib/materials/stock";
import { cancelVoucher, sendMaterial } from "./actions";

export type VoucherRow = {
  id: string;
  site_id: string;
  material_id: string;
  voucher_no: number;
  quantity: number;
  to_site_id: string | null;
  party_id: string | null;
  note: string | null;
  occurred_on: string;
  reverses_id: string | null;
};

export const VOUCHER_SELECT = "id, site_id, material_id, voucher_no, quantity, to_site_id, party_id, note, occurred_on, reverses_id";

export function Vouchers({
  lang,
  org,
  site,
  vouchers,
  materials,
  parties,
  siteName,
  canSend
}: {
  lang: Lang;
  org: string;
  site: string;
  vouchers: readonly VoucherRow[];
  /** Every material of the organisation the caller can see. */
  materials: readonly BalanceRow[];
  parties: readonly { id: string; name: string }[];
  siteName: ReadonlyMap<string, string>;
  canSend: boolean;
}) {
  const t = (key: Parameters<typeof tr>[1], vars?: Parameters<typeof tr>[2]) => tr(lang, key, vars);
  const material = new Map(materials.map((m) => [m.material_id, m]));
  const party = new Map(parties.map((p) => [p.id, p.name]));
  const number = new Map(vouchers.map((v) => [v.id, v.voucher_no]));
  const cancelled = new Set(vouchers.map((v) => v.reverses_id));
  // One id per rendered form, so a double submit is one voucher.
  const hidden = () => (
    <>
      <input type="hidden" name="org_id" value={org} />
      <input type="hidden" name="site_id" value={site} />
      <input type="hidden" name="voucher_id" value={randomUUID()} />
    </>
  );
  const mine = materials.filter((m) => m.site_id === site);
  const elsewhere = materials.filter((m) => m.site_id !== site);

  return (
    <Card title={t("ma.vouchers")} id="ma-vouchers">
      <DataTable<VoucherRow>
        caption={t("ma.vouchers")}
        rows={vouchers}
        rowKey={(v) => v.id}
        minWidth={680}
        empty={t("ma.vo.empty")}
        columns={[
          { key: "no", label: t("ma.vo.no"), render: (v) => v.voucher_no },
          { key: "date", label: t("common.date"), render: (v) => v.occurred_on },
          { key: "material", label: t("ma.col.material"), render: (v) => material.get(v.material_id)?.name ?? t("ma.col.material") },
          { key: "qty", label: t("ma.vo.qty"), numeric: true, render: (v) => `${formatQty(Number(v.quantity))} ${material.get(v.material_id)?.unit ?? ""}`.trim() },
          { key: "from", label: t("ma.vo.from"), render: (v) => siteName.get(v.site_id) ?? t("common.site") },
          { key: "to", label: t("ma.vo.to"), render: (v) => (v.to_site_id ? (siteName.get(v.to_site_id) ?? t("common.site")) : (party.get(v.party_id ?? "") ?? "")) },
          {
            key: "note",
            label: t("ma.vo.note"),
            render: (v) => (v.reverses_id ? t("ma.vo.cancels", { n: number.get(v.reverses_id) ?? "" }) : cancelled.has(v.id) ? t("ma.vo.cancelled") : (v.note ?? ""))
          },
          {
            key: "cancel",
            label: t("ma.vo.cancel"),
            noPrint: true,
            render: (v) =>
              canSend && !v.reverses_id && !cancelled.has(v.id) ? (
                <details>
                  <summary className="ax-btn ax-btn-secondary ax-btn-sm list-none">{t("ma.vo.cancel")}</summary>
                  <form action={cancelVoucher} className="mt-2">
                    {hidden()}
                    <input type="hidden" name="reverses_id" value={v.id} />
                    <PendingButton className="ax-btn ax-btn-secondary ax-btn-sm">{t("ma.vo.cancel")}</PendingButton>
                  </form>
                </details>
              ) : null
          }
        ]}
      />
      {canSend && mine.length > 0 && (
        <form action={sendMaterial} className="mt-4 grid max-w-md gap-3">
          {hidden()}
          <label className="au-field-row">
            <span className="ax-eyebrow">{t("ma.col.material")}</span>
            <select name="material_id" required defaultValue="" className={inputClass}>
              <option value="" disabled>{t("ma.vo.choose")}</option>
              {mine.map((m) => <option key={m.material_id} value={m.material_id}>{`${m.name} (${formatQty(m.balance)} ${m.unit})`}</option>)}
            </select>
          </label>
          <label className="au-field-row">
            <span className="ax-eyebrow">{t("ma.vo.dest")}</span>
            <select name="destination" required defaultValue="" className={inputClass}>
              <option value="" disabled>{t("ma.vo.choose")}</option>
              <optgroup label={t("ma.vo.sites")}>
                {elsewhere.map((m) => <option key={m.material_id} value={`m:${m.material_id}`}>{`${siteName.get(m.site_id) ?? t("common.site")} · ${m.name} (${m.unit})`}</option>)}
              </optgroup>
              <optgroup label={t("ma.vo.parties")}>
                {parties.map((p) => <option key={p.id} value={`p:${p.id}`}>{p.name}</option>)}
              </optgroup>
            </select>
          </label>
          <label className="au-field-row">
            <span className="ax-eyebrow">{t("ma.vo.qty")}</span>
            <input name="quantity" type="number" min="0.001" step="0.001" required inputMode="decimal" className={inputClass} />
          </label>
          <label className="au-field-row">
            <span className="ax-eyebrow">{t("common.date")}</span>
            <input name="occurred_on" type="date" required defaultValue={istToday(new Date())} className={inputClass} />
          </label>
          <label className="au-field-row">
            <span className="ax-eyebrow">{t("ma.vo.noteOptional")}</span>
            <input name="note" maxLength={300} className={inputClass} />
          </label>
          <PendingButton className={buttonClass}>{t("ma.vo.send")}</PendingButton>
        </form>
      )}
    </Card>
  );
}
