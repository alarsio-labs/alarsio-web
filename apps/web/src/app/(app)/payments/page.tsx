import { PendingButton } from "@/components/app/pending-button";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";
import { messageFor } from "@/lib/messages";
import { buttonClass, inputClass } from "@/components/form";
import { Card } from "@/components/app/card";
import { DataTable } from "@/components/app/data-table";
import { ExportBar } from "@/components/app/export-bar";
import { FilterBar } from "@/components/app/filter-bar";
import { ListPage } from "@/components/app/list-page";
import { ActionButton } from "@/components/app/row-actions";
import { Notice } from "@/components/app/notice";
import { PageHead } from "@/components/app/page-head";
import { PhotoLinks } from "@/components/app/photo-links";
import { StatusTag } from "@/components/app/status-tag";
import { formatInstant, todayInIndia } from "@/lib/dates";
import { formatRupees } from "@/lib/advances/rows";
import { readRecordPhotos } from "@/lib/cash/list";
import type { PaymentRow } from "@/lib/payments/rows";
import { paymentSortValues, readPaymentList, sumPaise, PAYMENT_LIMIT, PAYMENT_SORTS } from "@/lib/payments/list";
import { t as tr } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { readNames } from "@/lib/list/names";
import { hrefWith, pageSlice, readFilters, readPage, readSort, sortRows } from "@/lib/list/state";
import { siteFilter } from "@/lib/sites/filter";
import { declineRequest, markPaid, undoPayment } from "./actions";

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

  const lang = await getLang();
  const t = (key: Parameters<typeof tr>[1]) => tr(lang, key);
  const filters = readFilters(params);
  const siteId = siteFilter(params.site);
  const list = await readPaymentList(supabase, org, filters, siteId);
  const { partyName, siteName } = list;
  const values = paymentSortValues(siteName, partyName);
  const pendingSort = readSort(params, PAYMENT_SORTS, { key: "when", dir: "asc" }, "p");
  const decidedSort = readSort(params, PAYMENT_SORTS, { key: "when", dir: "desc" });
  const pending = sortRows(list.pending, pendingSort, values);
  const decided = sortRows(list.decided, decidedSort, values);
  // Photos only for the rows on screen: the photo column does not print.
  const onScreen = (rows: PaymentRow[], page: number) => {
    const { start, end } = pageSlice(rows.length, page);
    return rows.slice(start, end).map((r) => r.id);
  };
  const [names, photos] = await Promise.all([
    readNames(supabase, org, [...pending, ...decided].map((r) => r.requested_by ?? null)),
    readRecordPhotos(supabase, null, [...onScreen(pending, readPage(params, "p")), ...onScreen(decided, readPage(params))])
  ]);
  const error = messageFor(params.error);
  const saved = params.saved === "1";
  const today = todayInIndia();
  const href = (changes: Record<string, string | null>) => hrefWith("/payments", params, changes);
  const filtered = Boolean(filters.from || filters.to || filters.person || filters.q || siteId);
  const sorted: Record<string, string> = {
    ...(params.sort ? { sort: decidedSort.key, dir: decidedSort.dir } : {}),
    ...(params.psort ? { psort: pendingSort.key, pdir: pendingSort.dir } : {})
  };

  const common = [
    { key: "when", label: t("list.asked"), sortable: true, render: (r: PaymentRow) => formatInstant(r.requested_at, lang) },
    { key: "site", label: t("common.site"), sortable: true, render: (r: PaymentRow) => siteName.get(r.site_id) ?? "Site" },
    { key: "party", label: t("list.party"), sortable: true, render: (r: PaymentRow) => <Link href={`/parties/${r.party_id}?org=${org}`} className="underline">{partyName.get(r.party_id) ?? "Party"}</Link> },
    { key: "amount", label: t("list.amount"), numeric: true, sortable: true, render: (r: PaymentRow) => formatRupees(r.amount_paise) },
    { key: "note", label: t("list.note"), render: (r: PaymentRow) => r.note ?? "" },
    { key: "by", label: t("list.enteredBy"), render: (r: PaymentRow) => names.get(r.requested_by ?? "") ?? "—" },
    { key: "photos", label: t("cash.photos"), noPrint: true, render: (r: PaymentRow) => <PhotoLinks lang={lang} urls={photos.links.get(r.id)} /> }
  ];
  const hidden = (r: PaymentRow) => (
    <>
      <input type="hidden" name="org_id" value={org} />
      <input type="hidden" name="request_id" value={r.id} />
    </>
  );

  return (
    <ListPage
      eyebrow={orgRow.name}
      title="Payments"
      summary={[
        { label: t("list.waiting"), value: formatRupees(sumPaise(pending)) },
        { label: t("list.paid"), value: formatRupees(sumPaise(decided.filter((r) => r.status === "paid"))) }
      ]}
      notices={
        <>
          {error && <Notice kind="error">{error}</Notice>}
          {saved && !error && <Notice kind="info">Saved.</Notice>}
          {(list.pendingFailed || list.decidedFailed) && <Notice kind="error">Payment requests could not be loaded. Reload the page.</Notice>}
          {photos.failed && <Notice kind="error">{t("cash.photosFailed")}</Notice>}
          {list.dropped > 0 && <Notice kind="error">Some rows could not be shown. Reload, and tell the team if this stays.</Notice>}
        </>
      }
      filters={
        <FilterBar
          lang={lang}
          hidden={{ org, ...sorted }}
          values={filters}
          dates
          search={t("list.search")}
          selects={[
            { name: "site", label: t("common.site"), allLabel: t("common.all"), options: list.sites, value: siteId ?? "" },
            { name: "person", label: t("list.party"), allLabel: t("common.all"), options: list.parties, value: filters.person }
          ]}
          clearHref={`/payments?org=${org}`}
        />
      }
      exports={<ExportBar excelHref={hrefWith("/payments/export", params)} />}
    >
      <Card title={`Waiting for you (${pending.length})`} id="pay-pending">
        <p className="ax-empty mb-3 ax-noprint">
          A supervisor asked for these. Mark one paid to write the cash book and the party ledger together, or decline it with a reason.
        </p>
        <DataTable<PaymentRow>
          lang={lang}
          caption="Payment requests waiting for a decision"
          rows={pending}
          rowKey={(r) => r.id}
          minWidth={1000}
          empty={list.pendingFailed ? "Not loaded." : filtered ? t("list.noMatch") : "Nothing is waiting."}
          sort={{ ...pendingSort, href: (key, dir) => href({ psort: key, pdir: dir, ppage: null }) }}
          paging={{ page: readPage(params, "p"), href: (page) => href({ ppage: String(page) }) }}
          columns={[
            ...common,
            {
              key: "pay",
              label: "Mark paid",
              noPrint: true,
              render: (r) => (
                <form action={markPaid} className="flex flex-wrap items-center gap-2">
                  {hidden(r)}
                  <input name="paid_on" type="date" required defaultValue={today} max={today} aria-label="Paid on" className={inputClass} />
                  <select name="source" defaultValue="office" aria-label="Paid from" className={inputClass}>
                    <option value="office">Office</option>
                    <option value="site">Site cash box</option>
                  </select>
                  <PendingButton className={buttonClass}>Mark paid</PendingButton>
                </form>
              )
            },
            {
              key: "decline",
              label: "Decline",
              noPrint: true,
              render: (r) => (
                <form action={declineRequest} className="flex flex-wrap items-center gap-2">
                  {hidden(r)}
                  <input name="reason" required maxLength={1000} placeholder="Reason" aria-label="Reason" className={inputClass} />
                  <PendingButton className="ax-btn ax-btn-secondary ax-btn-sm">Decline</PendingButton>
                </form>
              )
            }
          ]}
        />
      </Card>

      <Card title={`Decided (${decided.length})`} id="pay-decided">
        <p className="ax-empty mb-3 ax-noprint">
          A decided request is never edited or deleted. To take back a payment, undo it: that writes the opposite row in both books.
        </p>
        <DataTable<PaymentRow>
          lang={lang}
          caption="Payment requests already decided"
          rows={decided}
          rowKey={(r) => r.id}
          minWidth={1000}
          empty={list.decidedFailed ? "Not loaded." : filtered ? t("list.noMatch") : "Nothing decided yet."}
          sort={{ ...decidedSort, href: (key, dir) => href({ sort: key, dir, page: null }) }}
          paging={{ page: readPage(params), href: (page) => href({ page: String(page) }) }}
          columns={[
            ...common,
            {
              key: "state",
              label: t("list.state"),
              render: (r) => <StatusTag tone={r.status === "paid" ? "ink" : "muted"}>{r.status === "paid" ? "Paid" : r.status === "declined" ? "Declined" : "Undone"}</StatusTag>
            },
            { key: "reason", label: t("common.reason"), render: (r) => r.reason ?? "" },
            {
              key: "undo",
              label: t("list.actions"),
              noPrint: true,
              render: (r) =>
                r.status !== "paid" ? null : (
                  <form action={undoPayment}>
                    {hidden(r)}
                    <ActionButton icon="undo" label={t("list.undoPayment")} />
                  </form>
                )
            }
          ]}
        />
        {list.capped && <p className="mt-2 ax-empty">Showing the latest {PAYMENT_LIMIT} decided requests.</p>}
      </Card>
    </ListPage>
  );
}
