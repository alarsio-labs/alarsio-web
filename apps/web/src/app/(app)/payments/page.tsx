import { redirect } from "next/navigation";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";
import { messageFor } from "@/lib/messages";
import { buttonClass, inputClass } from "@/components/form";
import { Card } from "@/components/app/card";
import { DataTable } from "@/components/app/data-table";
import { Notice } from "@/components/app/notice";
import { PageHead } from "@/components/app/page-head";
import { StatusTag } from "@/components/app/status-tag";
import { isSiteRow, rows } from "@/lib/reports/rows";
import { formatInstant, todayInIndia } from "@/lib/dates";
import { formatRupees } from "@/lib/advances/rows";
import { isPartyRow, isPaymentRow, type PaymentRow } from "@/lib/payments/rows";
import { declineRequest, markPaid, undoPayment } from "./actions";

const LIMIT = 500;

export const metadata = { title: "Payments" };

export default async function PaymentsPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const org = params.org;
  if (typeof org !== "string" || !UUID.test(org)) redirect("/dashboard");

  const supabase = await supabaseServer();
  const {
    data: { user }
  } = await getAuthUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(`/payments?org=${org}`)}`);

  // RLS decides which requests each person sees; this check only sends everyone else away.
  const [{ data: orgRow }, { data: canViewWages }, { data: canSee }] = await Promise.all([
    supabase.from("organizations").select("name").eq("id", org).maybeSingle(),
    supabase.rpc("can_view_wages", { p_org_id: org }),
    supabase.rpc("can_see_amounts", { p_org_id: org })
  ]);
  if (!orgRow || canViewWages !== true) redirect("/dashboard");
  // RLS returns no requests to a user whose amounts are hidden, so do not say "Nothing is waiting".
  if (canSee !== true) {
    return (
      <main className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:py-10">
        <PageHead eyebrow={orgRow.name} title="Payments" />
        <Notice kind="info">Amounts are hidden</Notice>
      </main>
    );
  }

  // Read apart, so a long history never pushes an old waiting request off the page.
  const requests = () =>
    supabase
      .from("payment_request_status")
      .select("id, site_id, party_id, amount_paise, note, status, requested_at, reviewed_at, reason")
      .eq("org_id", org);
  const [pendingRead, decidedRead, { data: partyData }, { data: siteData }] = await Promise.all([
    requests().eq("status", "pending").order("requested_at").limit(LIMIT),
    requests().neq("status", "pending").order("requested_at", { ascending: false }).limit(LIMIT),
    supabase.from("parties").select("id, name").eq("org_id", org),
    supabase.from("site_directory").select("id, name, status").eq("org_id", org)
  ]);

  const pending = rows(pendingRead.data, isPaymentRow);
  const decided = rows(decidedRead.data, isPaymentRow);
  const dropped = (pendingRead.data?.length ?? 0) + (decidedRead.data?.length ?? 0) - pending.length - decided.length;
  const readFailed = Boolean(pendingRead.error || decidedRead.error);
  const partyName = new Map(rows(partyData, isPartyRow).map((p) => [p.id, p.name]));
  const siteName = new Map(rows(siteData, isSiteRow).map((s) => [s.id, s.name]));
  const error = messageFor(params.error);
  const saved = params.saved === "1";
  const today = todayInIndia();

  const common = [
    { key: "when", label: "Asked", render: (r: PaymentRow) => formatInstant(r.requested_at) },
    { key: "site", label: "Site", render: (r: PaymentRow) => siteName.get(r.site_id) ?? "Site" },
    { key: "party", label: "Party", render: (r: PaymentRow) => partyName.get(r.party_id) ?? "Party" },
    { key: "amount", label: "Amount", numeric: true, render: (r: PaymentRow) => formatRupees(r.amount_paise) },
    { key: "note", label: "Note", render: (r: PaymentRow) => r.note ?? "" }
  ];
  const hidden = (r: PaymentRow) => (
    <>
      <input type="hidden" name="org_id" value={org} />
      <input type="hidden" name="request_id" value={r.id} />
    </>
  );

  return (
    <main className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:py-10">
      <PageHead eyebrow={orgRow.name} title="Payments" />

      {error && <Notice kind="error">{error}</Notice>}
      {saved && !error && <Notice kind="info">Saved.</Notice>}
      {readFailed && <Notice kind="error">Payment requests could not be loaded. Reload the page.</Notice>}
      {dropped > 0 && <Notice kind="error">Some rows could not be shown. Reload, and tell the team if this stays.</Notice>}

      <Card title={`Waiting for you (${pending.length})`} id="pay-pending">
        <p className="ax-empty mb-3">
          A supervisor asked for these. Mark one paid to write the cash book and the party ledger together, or decline it with a reason.
        </p>
        <DataTable<PaymentRow>
          caption="Payment requests waiting for a decision"
          rows={pending}
          rowKey={(r) => r.id}
          minWidth={900}
          empty={pendingRead.error ? "Not loaded." : "Nothing is waiting."}
          columns={[
            ...common,
            {
              key: "pay",
              label: "Mark paid",
              render: (r) => (
                <form action={markPaid} className="flex flex-wrap items-center gap-2">
                  {hidden(r)}
                  <input name="paid_on" type="date" required defaultValue={today} max={today} aria-label="Paid on" className={inputClass} />
                  <select name="source" defaultValue="office" aria-label="Paid from" className={inputClass}>
                    <option value="office">Office</option>
                    <option value="site">Site cash box</option>
                  </select>
                  <button type="submit" className={buttonClass}>Mark paid</button>
                </form>
              )
            },
            {
              key: "decline",
              label: "Decline",
              render: (r) => (
                <form action={declineRequest} className="flex flex-wrap items-center gap-2">
                  {hidden(r)}
                  <input name="reason" required maxLength={1000} placeholder="Reason" aria-label="Reason" className={inputClass} />
                  <button type="submit" className="ax-btn ax-btn-secondary ax-btn-sm">Decline</button>
                </form>
              )
            }
          ]}
        />
      </Card>

      <Card title={`Decided (${decided.length})`} id="pay-decided">
        <p className="ax-empty mb-3">
          A decided request is never edited or deleted. To take back a payment, undo it: that writes the opposite row in both books.
        </p>
        <DataTable<PaymentRow>
          caption="Payment requests already decided"
          rows={decided}
          rowKey={(r) => r.id}
          minWidth={900}
          empty={decidedRead.error ? "Not loaded." : "Nothing decided yet."}
          columns={[
            ...common,
            {
              key: "state",
              label: "State",
              render: (r) => <StatusTag tone={r.status === "paid" ? "ink" : "muted"}>{r.status === "paid" ? "Paid" : r.status === "declined" ? "Declined" : "Undone"}</StatusTag>
            },
            { key: "reason", label: "Reason", render: (r) => r.reason ?? "" },
            {
              key: "undo",
              label: "Undo",
              render: (r) =>
                r.status !== "paid" ? null : (
                  <form action={undoPayment}>
                    {hidden(r)}
                    <button type="submit" className="ax-btn ax-btn-secondary ax-btn-sm">Undo payment</button>
                  </form>
                )
            }
          ]}
        />
        {decided.length >= LIMIT && <p className="mt-2 ax-empty">Showing the latest {LIMIT} decided requests.</p>}
      </Card>
    </main>
  );
}
