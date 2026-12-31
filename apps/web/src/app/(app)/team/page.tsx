import { redirect } from "next/navigation";
import { APP_ROLES, isAppRole } from "@alarsio/types";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { Notice, inputClass } from "@/components/form";
import { ROLE_LABEL } from "@/lib/dashboard/memberships";
import { messageFor } from "@/lib/messages";
import { matchesText, searchTerm } from "@/lib/app/search";
import { getT } from "@/lib/i18n/server";
import { toMemberName, type MemberName } from "@/lib/sites/assignments";
import { Button } from "@/components/app/button";
import { Card } from "@/components/app/card";
import { DataTable } from "@/components/app/data-table";
import { SearchForm } from "@/components/app/search-form";
import { PageHead } from "@/components/app/page-head";
import { StatusTag } from "@/components/app/status-tag";
import type { StatusTone } from "@/lib/app/status";
import { InviteForm } from "./invite-form";
import { ResendButton } from "./resend-button";
import { changeRole, removeMember, revokeInvite, setHideAmounts } from "./actions";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

type InviteRow = { id: string; email: string; role: string; expires_at: string; accepted_at: string | null; revoked_at: string | null };

function isInviteRow(r: unknown): r is InviteRow {
  if (typeof r !== "object" || r === null) return false;
  const o = r as Record<string, unknown>;
  return typeof o.id === "string" && typeof o.email === "string" && typeof o.role === "string" && typeof o.expires_at === "string";
}

// An open or accepted invite is ink; a revoked or expired one is muted. None asks
// the owner to act, so none is red-deep.
const INVITE_TONE: Record<string, StatusTone> = { Open: "ink", Accepted: "ink", Revoked: "muted", Expired: "muted" };

function statusOf(i: InviteRow, now: number): string {
  if (i.accepted_at) return "Accepted";
  if (i.revoked_at) return "Revoked";
  if (Date.parse(i.expires_at) <= now) return "Expired";
  return "Open";
}

export const metadata = { title: "Team" };

export default async function TeamPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const org = params.org;
  if (typeof org !== "string" || !UUID.test(org)) redirect("/dashboard");
  const actionError = messageFor(params.error);
  const q = searchTerm(params.q);
  const t = await getT();

  const supabase = await supabaseServer();
  const {
    data: { user }
  } = await getAuthUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(`/team?org=${org}`)}`);

  // RLS returns this org only if the caller is a member, and invites only if
  // they are its owner. The page checks nothing the database does not.
  const [{ data: orgRow }, { data: isOwner }, invitesResult, membersResult, hiddenResult] = await Promise.all([
    supabase.from("organizations").select("name").eq("id", org).maybeSingle(),
    supabase.rpc("is_org_owner", { p_org_id: org }),
    supabase
      .from("invites")
      .select("id, email, role, expires_at, accepted_at, revoked_at")
      .eq("org_id", org)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase.rpc("org_member_names", { p_org_id: org }),
    supabase.from("memberships").select("user_id").eq("org_id", org).eq("hide_amounts", true)
  ]);
  if (!orgRow || isOwner !== true) redirect("/dashboard");

  const rows = Array.isArray(invitesResult.data) ? invitesResult.data.filter(isInviteRow).filter((i) => matchesText(q, i.email)) : [];
  const members = Array.isArray(membersResult.data)
    ? membersResult.data
        .map(toMemberName)
        .filter((m) => m !== null)
        .filter((m) => matchesText(q, m.full_name, ROLE_LABEL[m.role]))
    : [];
  const hidden = new Set((hiddenResult.data ?? []).map((m) => m.user_id));
  const now = Date.now();

  return (
    <main className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:py-10">
      <PageHead eyebrow={orgRow.name} title="Team" />
      {actionError && <Notice kind="error">{actionError}</Notice>}
      {params.saved === "1" && !actionError && <Notice kind="info">{t("form.saved")}</Notice>}
      <SearchForm hidden={{ org }} q={q} label="Search by name, role or email" clearHref={`/team?org=${org}`} />

      <div className="ov-columns">
        <div className="grid gap-6">
          <Card title="Members" id="tm-members">
            {membersResult.error || hiddenResult.error ? (
              <Notice kind="error">{messageFor("members_failed")}</Notice>
            ) : (
              <DataTable<MemberName>
                caption="Members"
                rows={members}
                rowKey={(m) => m.user_id}
                minWidth={480}
                empty={q ? "No member matches that search." : "No members yet."}
                columns={[
                  { key: "name", label: "Name", render: (m) => m.full_name ?? "No name yet" },
                  {
                    key: "role",
                    label: "Role",
                    render: (m) => (
                      <form action={changeRole} className="ov-tags items-center">
                        <input type="hidden" name="org_id" value={org} />
                        <input type="hidden" name="user_id" value={m.user_id} />
                        <select name="role" defaultValue={m.role} aria-label={`Role for ${m.full_name ?? "this member"}`} className={inputClass}>
                          {APP_ROLES.map((r) => (
                            <option key={r} value={r}>{ROLE_LABEL[r]}</option>
                          ))}
                        </select>
                        <Button type="submit" variant="secondary">Save</Button>
                      </form>
                    )
                  },
                  {
                    key: "amounts",
                    label: "Amounts",
                    // An owner always sees amounts, so there is nothing to switch.
                    render: (m) =>
                      m.role === "owner" ? (
                        "Shown"
                      ) : (
                        <form action={setHideAmounts} className="ov-tags items-center">
                          <input type="hidden" name="org_id" value={org} />
                          <input type="hidden" name="user_id" value={m.user_id} />
                          <input type="hidden" name="hidden" value={String(!hidden.has(m.user_id))} />
                          {hidden.has(m.user_id) ? "Hidden" : "Shown"}
                          <Button type="submit" variant="secondary" aria-label={`${hidden.has(m.user_id) ? "Show" : "Hide"} amounts for ${m.full_name ?? "this member"}`}>
                            {hidden.has(m.user_id) ? "Show" : "Hide"}
                          </Button>
                        </form>
                      )
                  },
                  {
                    key: "remove",
                    label: "Remove",
                    // Two steps with no JavaScript: open the box, then confirm. Not on your own row.
                    render: (m) =>
                      m.user_id === user.id ? null : (
                        <details>
                          <summary className="cursor-pointer underline">Remove</summary>
                          <form action={removeMember} className="mt-2 grid gap-2">
                            <input type="hidden" name="org_id" value={org} />
                            <input type="hidden" name="user_id" value={m.user_id} />
                            <p className="ax-empty">They lose access at once. Their records stay.</p>
                            <Button type="submit" variant="secondary">Yes, remove {m.full_name ?? "this member"}</Button>
                          </form>
                        </details>
                      )
                  }
                ]}
              />
            )}
          </Card>

          <Card title="Invites" id="tm-invites">
            {invitesResult.error ? (
              <Notice kind="error">{messageFor("invites_failed")}</Notice>
            ) : (
              <DataTable<InviteRow>
                caption="Invites"
                rows={rows}
                rowKey={(i) => i.id}
                minWidth={520}
                empty={q ? "No invite matches that search." : "No invites yet."}
                columns={[
                  { key: "email", label: "Email", render: (i) => <span className="break-all">{i.email}</span> },
                  { key: "role", label: "Role", render: (i) => (isAppRole(i.role) ? ROLE_LABEL[i.role] : i.role) },
                  {
                    key: "status",
                    label: "Status",
                    render: (i) => {
                      const status = statusOf(i, now);
                      return (
                        <span className="ov-tags items-center">
                          <StatusTag tone={INVITE_TONE[status] ?? "ink"}>{status}</StatusTag>
                          {(status === "Open" || status === "Expired") && <ResendButton orgId={org} inviteId={i.id} />}
                          {status === "Open" && (
                            <form action={revokeInvite}>
                              <input type="hidden" name="org_id" value={org} />
                              <input type="hidden" name="invite_id" value={i.id} />
                              <Button type="submit" variant="secondary">Revoke</Button>
                            </form>
                          )}
                        </span>
                      );
                    }
                  }
                ]}
              />
            )}
          </Card>
        </div>

        <Card title="Invite someone" id="tm-invite">
          <InviteForm orgId={org} />
        </Card>
      </div>
    </main>
  );
}
