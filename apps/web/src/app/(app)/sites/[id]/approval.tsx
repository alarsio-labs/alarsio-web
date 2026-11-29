import { inputClass } from "@/components/form";
import { Button } from "@/components/app/button";
import { Card } from "@/components/app/card";
import { Notice } from "@/components/app/notice";
import type { SiteRecord } from "@/lib/sites/rows";
import { reviewSite } from "../actions";

// Where an unapproved site stands, for everyone who opens it, and the owner's two buttons.
// Drawn only while FLAG_SITE_APPROVAL is on; review_site() decides who may (ADR-062).
export function Approval({ org, site, canReview }: { org: string; site: SiteRecord; canReview: boolean }) {
  if (site.approval_status === "approved") return null;
  const pending = site.approval_status === "pending";
  const hidden = (decision: string) => (
    <>
      <input type="hidden" name="org_id" value={org} />
      <input type="hidden" name="site_id" value={site.id} />
      <input type="hidden" name="decision" value={decision} />
    </>
  );

  return (
    <>
      <Notice kind={pending ? "info" : "error"}>
        {pending
          ? "This site is waiting for the owner to approve it. No attendance, report or material record can be taken here until then."
          : `The owner rejected this site: ${site.rejection_reason ?? "no reason given"}. No records can be taken here.`}
      </Notice>
      {canReview && site.status !== "archived" && (
        <Card title="Approval" id="si-approval">
          <div className="grid gap-4">
            <form action={reviewSite}>
              {hidden("approved")}
              <Button type="submit">Approve this site</Button>
            </form>
            {pending && (
              <form action={reviewSite} className="grid gap-2">
                {hidden("rejected")}
                <label className="au-field-row">
                  <span className="ax-eyebrow">Reason for rejecting</span>
                  <textarea name="reason" required maxLength={1000} rows={2} className={inputClass} />
                </label>
                <div>
                  <Button type="submit" variant="secondary">Reject this site</Button>
                </div>
              </form>
            )}
          </div>
        </Card>
      )}
    </>
  );
}
