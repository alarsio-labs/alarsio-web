"use client";

import { useState, useTransition, type ReactNode, type SyntheticEvent } from "react";
import { buttonClasses } from "@/components/app/button";
import { useT } from "@/components/app/lang-provider";
import { Notice } from "@/components/app/notice";
import { inputClass } from "@/components/form";
import { DEFAULT_SAC, GST_RATES_BP, GSTIN_PATTERN, STATES, type InvoiceRow, type LineRow } from "@/lib/invoices/invoices";
import { messageFor } from "@/lib/messages";
import { saveInvoice } from "../actions";

export type Header = Partial<
  Pick<InvoiceRow, "seller_name" | "seller_address" | "seller_gstin" | "seller_state" | "client_name" | "client_address" | "client_gstin" | "client_state" | "supply_state" | "gst_rate_bp">
>;
type Line = Partial<Pick<LineRow, "description" | "sac" | "quantity" | "unit" | "rate_paise">>;

export function InvoiceForm({
  org,
  site,
  invoiceId,
  correctsId,
  date,
  header,
  lines
}: {
  org: string;
  site: string;
  invoiceId: string;
  correctsId: string | null;
  date: string;
  header: Header;
  lines: Line[];
}) {
  const t = useT();
  const [rows, setRows] = useState(() => (lines.length ? lines : [{}]).map((line, key) => ({ key, line: line as Line })));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  // Sent by hand, not through `action`: React would clear the fields after a refusal.
  function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    start(async () => {
      const result = await saveInvoice(form);
      setError(result?.error ?? null);
    });
  }

  const field = (label: string, input: ReactNode) => (
    <label className="au-field-row">
      <span className="ax-eyebrow">{label}</span>
      {input}
    </label>
  );

  const stateSelect = (name: string, label: string, value: string | undefined) =>
    field(
      label,
      <select name={name} required defaultValue={value ?? ""} className={inputClass}>
        <option value="" disabled>{t("iv.choose")}</option>
        {STATES.map(([code, stateLabel]) => (
          <option key={code} value={code}>{stateLabel}</option>
        ))}
      </select>
    );

  const party = (side: "seller" | "client", title: string) => (
    <fieldset className="grid content-start gap-3">
      <legend className="font-bold">{title}</legend>
      {field(t("iv.name"), <input name={`${side}_name`} required maxLength={200} defaultValue={header[`${side}_name`]} className={inputClass} />)}
      {field(t("iv.address"), <textarea name={`${side}_address`} required maxLength={500} rows={3} defaultValue={header[`${side}_address`]} className={inputClass} />)}
      {field(t("iv.gstin"), <input name={`${side}_gstin`} maxLength={15} pattern={GSTIN_PATTERN} defaultValue={header[`${side}_gstin`] ?? ""} className={inputClass} />)}
      {stateSelect(`${side}_state`, t("iv.state"), header[`${side}_state`])}
    </fieldset>
  );

  return (
    <form onSubmit={submit} className="grid gap-6">
      <input type="hidden" name="org_id" value={org} />
      <input type="hidden" name="site_id" value={site} />
      <input type="hidden" name="invoice_id" value={invoiceId} />
      {correctsId && <input type="hidden" name="corrects_id" value={correctsId} />}

      <div className="grid max-w-md gap-3">
        {field(t("iv.col.date"), <input name="invoice_date" type="date" required defaultValue={date} className={inputClass} />)}
      </div>

      {!correctsId && (
        <>
          <div className="grid gap-6 md:grid-cols-2">
            {party("seller", t("iv.from"))}
            {party("client", t("iv.to"))}
          </div>
          <div className="grid max-w-md gap-3">
            {stateSelect("supply_state", t("iv.supplyState"), header.supply_state)}
            {field(
              t("iv.gstRate"),
              <select name="gst_rate_bp" defaultValue={header.gst_rate_bp ?? 1800} className={inputClass}>
                {GST_RATES_BP.map((rate) => (
                  <option key={rate} value={rate}>{rate / 100}%</option>
                ))}
              </select>
            )}
          </div>
        </>
      )}

      <fieldset className="grid gap-4">
        <legend className="font-bold">{t("iv.lines")}</legend>
        {rows.map(({ key, line }) => (
          <div key={key} className="grid gap-3 sm:grid-cols-6">
            <div className="sm:col-span-2">{field(t("iv.description"), <input name="line_description" maxLength={500} defaultValue={line.description} className={inputClass} />)}</div>
            {field(t("iv.sac"), <input name="line_sac" inputMode="numeric" pattern="[0-9]{4,8}" defaultValue={line.sac ?? DEFAULT_SAC} className={inputClass} />)}
            {field(t("iv.quantity"), <input name="line_quantity" inputMode="decimal" pattern="[0-9]{1,7}(\.[0-9]{1,3})?" defaultValue={line.quantity} className={inputClass} />)}
            {field(t("iv.unit"), <input name="line_unit" maxLength={20} defaultValue={line.unit} className={inputClass} />)}
            {field(t("iv.rate"), <input name="line_rate" inputMode="decimal" pattern="[0-9]{1,9}(\.[0-9]{1,2})?" defaultValue={line.rate_paise === undefined ? "" : line.rate_paise / 100} className={inputClass} />)}
          </div>
        ))}
        {rows.length < 100 && (
          <button type="button" className={`${buttonClasses("secondary")} justify-self-start`} onClick={() => setRows((all) => [...all, { key: (all.at(-1)?.key ?? 0) + 1, line: {} }])}>
            {t("iv.addLine")}
          </button>
        )}
      </fieldset>

      {error && <Notice kind="error">{messageFor(error)}</Notice>}
      <button type="submit" disabled={pending} className={`${buttonClasses()} justify-self-start`}>{t("iv.save")}</button>
    </form>
  );
}
