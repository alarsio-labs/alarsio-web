import { inputClass } from "@/components/form";
import { Button } from "@/components/app/button";
import { Card } from "@/components/app/card";
import { DataTable } from "@/components/app/data-table";
import { StatusTag } from "@/components/app/status-tag";
import { formatQty } from "@/lib/materials/stock";
import { requestState, type RequestRow } from "@/lib/materials/requests";
import { formatDay } from "@/lib/dates";
import { t as tr, type Lang } from "@/lib/i18n";
import { reviewMaterialRequest } from "./actions";

const TONE = { pending: "action", approved: "ink", sent: "action", rejected: "muted", received: "muted" } as const;

// What supervisors asked for, and the approve, sent and reject buttons for whoever may decide
// (ADR-063, #476). Across sites it names the site. Drawn only while the module is on (ADR-092); review_material_request() decides who may.
export function Requests({
  lang,
  org,
  rows,
  materials,
  canReview,
  siteNames,
  photoUrls,
  title,
  from
}: {
  lang: Lang;
  org: string;
  rows: RequestRow[];
  materials: Map<string, { name: string; unit: string }>;
  canReview: (siteId: string) => boolean;
  siteNames?: Map<string, string>;
  photoUrls: Map<string, string>;
  title?: string;
  /** The page a decision goes back to; the materials page of the site if not given. */
  from?: "requests";
}) {
  const t = (key: Parameters<typeof tr>[1], vars?: Parameters<typeof tr>[2]) => tr(lang, key, vars);
  const hidden = (r: RequestRow, decision: string) => (
    <>
      <input type="hidden" name="org_id" value={org} />
      <input type="hidden" name="site_id" value={r.site_id} />
      {from && <input type="hidden" name="from" value={from} />}
      <input type="hidden" name="request_id" value={r.id} />
      <input type="hidden" name="decision" value={decision} />
    </>
  );

  return (
    <Card title={title ?? t("rq.title", { n: rows.length })} id="ma-requests">
      <p className="ax-empty mb-3">
        {t("rq.hint")}
      </p>
      <DataTable<RequestRow>
        caption={siteNames ? t("link.requests") : t("rq.caption")}
        rows={rows}
        rowKey={(r) => r.id}
        minWidth={720}
        empty={t("rq.empty")}
        columns={[
          ...(siteNames ? [{ key: "site", label: t("common.site"), render: (r: RequestRow) => siteNames.get(r.site_id) ?? "" }] : []),
          { key: "material", label: t("ma.col.material"), render: (r) => materials.get(r.material_id)?.name ?? t("ma.col.material") },
          {
            key: "qty",
            label: t("rq.col.asked"),
            numeric: true,
            render: (r) => `${formatQty(r.quantity)} ${materials.get(r.material_id)?.unit ?? ""}`
          },
          { key: "note", label: t("att.col.note"), render: (r) => (
            <span className="grid gap-1">
              {r.note ?? ""}
              {r.photo && photoUrls.get(r.photo) && (
                <a href={photoUrls.get(r.photo)} target="_blank" rel="noreferrer" className="underline">{t("rq.photo")}</a>
              )}
            </span>
          ) },
          { key: "on", label: t("rq.col.requested"), render: (r) => formatDay(r.requested_at.slice(0, 10)) },
          { key: "by", label: t("rq.col.neededBy"), render: (r) => (r.needed_by ? formatDay(r.needed_by) : "") },
          {
            key: "state",
            label: t("rq.col.decision"),
            render: (r) => (
              <span className="grid gap-1">
                <StatusTag tone={TONE[requestState(r)]}>{t(`rq.state.${requestState(r)}`)}</StatusTag>
                {r.reason && <span className="ax-empty">{r.reason}</span>}
              </span>
            )
          },
          {
            key: "act",
            label: t("rq.col.decide"),
            render: (r) =>
              r.status === "approved" && !r.received && canReview(r.site_id) ? (
                <form action={reviewMaterialRequest}>
                  {hidden(r, "sent")}
                  <Button type="submit">{t("rq.sentBtn")}</Button>
                </form>
              ) : r.status === "pending" && canReview(r.site_id) ? (
                <div className="grid min-w-56 gap-2">
                  <form action={reviewMaterialRequest}>
                    {hidden(r, "approved")}
                    <Button type="submit">{t("common.approve")}</Button>
                  </form>
                  <details>
                    <summary className="ax-btn ax-btn-secondary ax-btn-sm list-none">{t("common.reject")}</summary>
                    <form action={reviewMaterialRequest} className="mt-2 grid gap-2">
                      {hidden(r, "rejected")}
                      <label className="au-field-row">
                        <span className="ax-eyebrow">{t("rq.rejectReason")}</span>
                        <textarea name="reason" required maxLength={1000} rows={2} className={inputClass} />
                      </label>
                      <Button type="submit" variant="secondary">{t("rq.rejectBtn")}</Button>
                    </form>
                  </details>
                </div>
              ) : null
          }
        ]}
      />
    </Card>
  );
}
