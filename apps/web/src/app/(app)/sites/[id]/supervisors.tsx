import { inputClass } from "@/components/form";
import { Button } from "@/components/app/button";
import { Card } from "@/components/app/card";
import { Notice } from "@/components/app/notice";
import {
  BACKDATE_CHOICES,
  HISTORY_LIMIT,
  backdateLabel,
  eligibleMembers,
  memberLabel,
  utcDate,
  type AssignmentRecord,
  type MemberName,
  type PendingInvite
} from "@/lib/sites/assignments";
import { t, type Lang } from "@/lib/i18n";
import { assignSupervisor, removeSupervisor, setBackdateLimit } from "../actions";

type Props = {
  org: string;
  siteId: string;
  /** Draws the back-date control. Presentation only: the database checks the caller. */
  isOwner: boolean;
  archived: boolean;
  /** null when the member names could not be read: rows then show "Unknown member". */
  members: MemberName[] | null;
  open: AssignmentRecord[];
  closed: AssignmentRecord[];
  capped: boolean;
  lang: Lang;
  approval: "pending" | "approved" | "rejected";
  /** Invited and not joined: they cannot be picked yet, so the card says why. */
  invited: PendingInvite[];
};

const roleOf = (members: readonly MemberName[], userId: string) => members.find((m) => m.user_id === userId)?.role;

export function Supervisors({ org, siteId, isOwner, archived, members, open, closed, capped, lang, approval, invited }: Props) {
  const known = members ?? [];
  const who = (userId: string) => memberLabel(known, userId);
  const eligible = members && !archived ? eligibleMembers(members, open) : [];

  return (
    <Card title="People on this site" id="si-supervisors">

      {members === null && (
        <div className="mt-3">
          <Notice kind="error">Member names could not be loaded, so people show as unknown and nobody can be assigned. Reload to try again.</Notice>
        </div>
      )}

      {!archived && approval !== "approved" && (
        <div className="mt-3">
          <Notice kind="info">{t(lang, approval === "pending" ? "sup.waiting" : "sup.rejected")}</Notice>
        </div>
      )}

      {open.length === 0 ? (
        <p className="mt-2 text-sm text-neutral-600">Nobody is assigned to this site.</p>
      ) : (
        <ul className="ov-todo mt-3">
          {open.map((a) => (
            <li key={a.id}>
              <span>
                <span className="font-medium">{who(a.user_id)}</span>
                {roleOf(known, a.user_id) && <span className="text-neutral-500"> · {roleOf(known, a.user_id)}</span>}
                <span className="mt-0.5 block text-neutral-600">
                  Assigned {utcDate(a.assigned_at)} by {who(a.assigned_by)}
                </span>
                <span className="mt-0.5 block text-neutral-600">Back-date limit: {backdateLabel(a.backdate_limit_days)}</span>
                {isOwner && !archived && (
                  <form action={setBackdateLimit} className="mt-2 flex flex-wrap items-end gap-2">
                    <input type="hidden" name="org_id" value={org} />
                    <input type="hidden" name="site_id" value={siteId} />
                    <input type="hidden" name="user_id" value={a.user_id} />
                    <label className="au-field-row">
                      <span className="ax-eyebrow">Back-date limit for {who(a.user_id)}</span>
                      <select name="days" defaultValue={a.backdate_limit_days === null ? "" : String(a.backdate_limit_days)} className={inputClass}>
                        <option value="">No limit</option>
                        {[...new Set([...BACKDATE_CHOICES, ...(a.backdate_limit_days === null ? [] : [a.backdate_limit_days])])]
                          .sort((x, y) => x - y)
                          .map((d) => <option key={d} value={d}>{backdateLabel(d)}</option>)}
                      </select>
                    </label>
                    <Button type="submit" variant="secondary" aria-label={`Save back-date limit for ${who(a.user_id)}`}>Save limit</Button>
                  </form>
                )}
              </span>
              {!archived && (
                <form action={removeSupervisor}>
                  <input type="hidden" name="org_id" value={org} />
                  <input type="hidden" name="site_id" value={siteId} />
                  <input type="hidden" name="assignment_id" value={a.id} />
                  <Button type="submit" variant="secondary" aria-label={`Remove ${who(a.user_id)}`}>Remove</Button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}

      {!archived && eligible.length > 0 && (
        <form action={assignSupervisor} className="mt-4 flex flex-wrap items-end gap-3">
          <input type="hidden" name="org_id" value={org} />
          <input type="hidden" name="site_id" value={siteId} />
          <label className="au-field-row min-w-0 flex-1">
            <span className="ax-eyebrow">Add a person</span>
            <select name="user_id" required defaultValue="" className={inputClass}>
              <option value="" disabled>Choose a person</option>
              {eligible.map((m) => (
                <option key={m.user_id} value={m.user_id}>{memberLabel(known, m.user_id)} · {m.role}</option>
              ))}
            </select>
          </label>
          <Button type="submit">Assign</Button>
        </form>
      )}
      {!archived && members !== null && eligible.length === 0 && (
        <p className="mt-3 text-xs text-neutral-500">
          Everyone but the owner is already on this site, or there is nobody else yet. Invite people from the team page.
        </p>
      )}
      {!archived && <p className="mt-3 text-xs text-neutral-500">{t(lang, "sup.onlySupervisors")}</p>}
      {!archived && invited.length > 0 && (
        <>
          <h3 className="ax-eyebrow mt-4">{t(lang, "sup.notJoined")}</h3>
          <ul className="ov-todo mt-2">
            {invited.map((i) => (
              <li key={i.email}>
                <span>
                  <span className="font-medium">{i.email}</span>
                  <span className="text-neutral-500"> · {i.role}</span>
                  <span className="mt-0.5 block text-neutral-600">{t(lang, i.expired ? "sup.expired" : "sup.pending")}</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      {closed.length > 0 && (
        <>
          <h3 className="mt-6 ax-eyebrow">History</h3>
          <ul className="ov-todo mt-2">
            {closed.map((a) => (
              <li key={a.id} className="block">
                <span className="font-medium">{who(a.user_id)}</span>
                {roleOf(known, a.user_id) && <span className="text-neutral-500"> · {roleOf(known, a.user_id)}</span>}
                <span className="mt-0.5 block text-neutral-600">
                  Assigned {utcDate(a.assigned_at)} by {who(a.assigned_by)}. Removed {utcDate(a.unassigned_at ?? "")} by{" "}
                  {who(a.unassigned_by ?? "")}.
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {capped && (
        <p className="mt-2 text-xs text-neutral-500">Showing the newest {HISTORY_LIMIT} assignments. Older ones are not shown.</p>
      )}
      <p className="mt-2 ax-empty">Dates are in UTC.</p>
    </Card>
  );
}
