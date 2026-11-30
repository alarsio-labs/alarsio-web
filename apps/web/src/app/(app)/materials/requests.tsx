import { inputClass } from "@/components/form";
import { Button } from "@/components/app/button";
import { Card } from "@/components/app/card";
import { DataTable } from "@/components/app/data-table";
import { StatusTag } from "@/components/app/status-tag";
import { formatQty } from "@/lib/materials/stock";
import type { RequestRow } from "@/lib/materials/requests";
import { reviewMaterialRequest } from "./actions";

const LABEL = { pending: "Waiting", approved: "Approved", rejected: "Rejected" } as const;
const TONE = { pending: "action", approved: "ink", rejected: "muted" } as const;

// What supervisors asked for at one site, and the approve and reject buttons for whoever may decide
// (ADR-063). Drawn only while FLAG_MATERIAL_REQUESTS is on; review_material_request() decides who may.
export function Requests({
  org,
  siteId,
  rows,
  materials,
  canReview
}: {
  org: string;
  siteId: string;
  rows: RequestRow[];
  materials: Map<string, { name: string; unit: string }>;
  canReview: boolean;
}) {
  const hidden = (r: RequestRow, decision: string) => (
    <>
      <input type="hidden" name="org_id" value={org} />
      <input type="hidden" name="site_id" value={siteId} />
      <input type="hidden" name="request_id" value={r.id} />
      <input type="hidden" name="decision" value={decision} />
    </>
  );

  return (
    <Card title={`Material requests (${rows.length})`} id="ma-requests">
      <p className="ax-empty mb-3">
        A supervisor asks for material from the phone. Approving is permission to buy: it does not change the stock. The
        stock changes when the supervisor records what arrives.
      </p>
      <DataTable<RequestRow>
        caption="Material requests at this site"
        rows={rows}
        rowKey={(r) => r.id}
        minWidth={720}
        empty="No requests yet."
        columns={[
          { key: "material", label: "Material", render: (r) => materials.get(r.material_id)?.name ?? "Material" },
          {
            key: "qty",
            label: "Asked for",
            numeric: true,
            render: (r) => `${formatQty(r.quantity)} ${materials.get(r.material_id)?.unit ?? ""}`
          },
          { key: "note", label: "Note", render: (r) => r.note ?? "" },
          { key: "on", label: "Requested", render: (r) => r.requested_at.slice(0, 10) },
          {
            key: "state",
            label: "Decision",
            render: (r) => (
              <span className="grid gap-1">
                <StatusTag tone={TONE[r.status]}>{LABEL[r.status]}</StatusTag>
                {r.reason && <span className="ax-empty">{r.reason}</span>}
              </span>
            )
          },
          {
            key: "act",
            label: "Decide",
            render: (r) =>
              r.status === "pending" && canReview ? (
                <div className="grid min-w-56 gap-2">
                  <form action={reviewMaterialRequest}>
                    {hidden(r, "approved")}
                    <Button type="submit">Approve</Button>
                  </form>
                  <details>
                    <summary className="ax-btn ax-btn-secondary ax-btn-sm list-none">Reject</summary>
                    <form action={reviewMaterialRequest} className="mt-2 grid gap-2">
                      {hidden(r, "rejected")}
                      <label className="au-field-row">
                        <span className="ax-eyebrow">Reason for rejecting</span>
                        <textarea name="reason" required maxLength={1000} rows={2} className={inputClass} />
                      </label>
                      <Button type="submit" variant="secondary">Reject request</Button>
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
