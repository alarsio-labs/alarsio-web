import { inputClass } from "@/components/form";
import { Button } from "@/components/app/button";
import { Card } from "@/components/app/card";
import { DataTable } from "@/components/app/data-table";
import { StatusTag } from "@/components/app/status-tag";
import { formatQty } from "@/lib/materials/stock";
import type { RequestRow } from "@/lib/materials/requests";
import { t as tr, type Lang } from "@/lib/i18n";
import { reviewMaterialRequest } from "./actions";

const LABEL = { pending: "Waiting", approved: "Approved", rejected: "Rejected" } as const;
const TONE = { pending: "action", approved: "ink", rejected: "muted" } as const;

// What supervisors asked for at one site, and the approve and reject buttons for whoever may decide
// (ADR-063). Drawn only while FLAG_MATERIAL_REQUESTS is on; review_material_request() decides who may.
export function Requests({
  lang,
  org,
  siteId,
  rows,
  materials,
  canReview
}: {
  lang: Lang;
  org: string;
  siteId: string;
  rows: RequestRow[];
  materials: Map<string, { name: string; unit: string }>;
  canReview: boolean;
}) {
  const t = (key: Parameters<typeof tr>[1], vars?: Parameters<typeof tr>[2]) => tr(lang, key, vars);
  const hidden = (r: RequestRow, decision: string) => (
    <>
      <input type="hidden" name="org_id" value={org} />
      <input type="hidden" name="site_id" value={siteId} />
      <input type="hidden" name="request_id" value={r.id} />
      <input type="hidden" name="decision" value={decision} />
    </>
  );

  return (
    <Card title={t("rq.title", { n: rows.length })} id="ma-requests">
      <p className="ax-empty mb-3">
        {t("rq.hint")}
      </p>
      <DataTable<RequestRow>
        caption={t("rq.caption")}
        rows={rows}
        rowKey={(r) => r.id}
        minWidth={720}
        empty={t("rq.empty")}
        columns={[
          { key: "material", label: t("ma.col.material"), render: (r) => materials.get(r.material_id)?.name ?? t("ma.col.material") },
          {
            key: "qty",
            label: t("rq.col.asked"),
            numeric: true,
            render: (r) => `${formatQty(r.quantity)} ${materials.get(r.material_id)?.unit ?? ""}`
          },
          { key: "note", label: t("att.col.note"), render: (r) => r.note ?? "" },
          { key: "on", label: t("rq.col.requested"), render: (r) => r.requested_at.slice(0, 10) },
          {
            key: "state",
            label: t("rq.col.decision"),
            render: (r) => (
              <span className="grid gap-1">
                <StatusTag tone={TONE[r.status]}>{LABEL[r.status]}</StatusTag>
                {r.reason && <span className="ax-empty">{r.reason}</span>}
              </span>
            )
          },
          {
            key: "act",
            label: t("rq.col.decide"),
            render: (r) =>
              r.status === "pending" && canReview ? (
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
