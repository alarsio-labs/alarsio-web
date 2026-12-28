import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";
import { dayLabel } from "@/lib/app/dates";
import { formatInstant } from "@/lib/dates";
import { PHOTO_URL_SECONDS } from "@/lib/cash/list";
import { isSiteRow, rows } from "@/lib/reports/rows";
import { formatPaise } from "@/lib/wages/summary";
import { partyStatement, readTab, sumPartyBalances, type PartyLine, type PartyTotals } from "@/lib/people/ledger";
import { t as tr } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { Card } from "@/components/app/card";
import { DataTable } from "@/components/app/data-table";
import { Notice } from "@/components/app/notice";
import { PageHead } from "@/components/app/page-head";
import { StatusTag } from "@/components/app/status-tag";
import { SummaryBar } from "@/components/app/summary-bar";
import { Tabs } from "@/components/app/tabs";

// One party (#470). Everything is read under RLS, so it covers the sites the caller can see,
// and gives a user with hidden amounts no rows.

type Request = { id: string; site_id: string; amount_paise: number; note: string | null; status: "pending" | "paid" | "declined" | "undone"; requested_at: string };
type Entry = ReturnType<typeof partyStatement>[number];
type Photo = { id: string; storage_path: string; created_at: string };

const TABS = ["statement", "materials", "payments", "documents"] as const;
const LIMIT = 500;
/** How many bills and requests the Documents tab looks at, newest first. */
const PHOTO_RECORDS = 50;

export async function generateMetadata() {
  return { title: tr(await getLang(), "pp.partyEyebrow") };
}

export default async function PartyPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const lang = await getLang();
  const t = (key: Parameters<typeof tr>[1], vars?: Parameters<typeof tr>[2]) => tr(lang, key, vars);
  const { id } = await params;
  const query = await searchParams;
  const org = query.org;
  if (!UUID.test(id) || typeof org !== "string" || !UUID.test(org)) redirect("/dashboard");

  const supabase = await supabaseServer();
  const {
    data: { user }
  } = await getAuthUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(`/parties/${id}?org=${org}`)}`);

  const [{ data: party }, { data: canView }, { data: canSee }] = await Promise.all([
    supabase.from("parties").select("id, name").eq("id", id).eq("org_id", org).maybeSingle(),
    supabase.rpc("can_view_wages", { p_org_id: org }),
    supabase.rpc("can_see_amounts", { p_org_id: org })
  ]);
  if (canView !== true) redirect("/dashboard");
  if (!party) redirect(`/parties?org=${org}`);

  const tab = readTab(query.tab, TABS);
  const [balanceRead, lineRead, requestRead, siteRead] = await Promise.all([
    supabase.from("party_balances").select("credit_paise, debit_paise, balance_paise").eq("org_id", org).eq("party_id", id),
    supabase
      .from("party_ledger_lines")
      .select("id, site_id, entry_date, created_at, kind, amount_paise, note, reverses_id")
      .eq("org_id", org)
      .eq("party_id", id)
      .order("entry_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(LIMIT),
    supabase
      .from("payment_request_status")
      .select("id, site_id, amount_paise, note, status, requested_at")
      .eq("org_id", org)
      .eq("party_id", id)
      .order("requested_at", { ascending: false })
      .limit(LIMIT),
    supabase.from("site_directory").select("id, name, status").eq("org_id", org)
  ]);

  const seesAmounts = canSee === true;
  const total = sumPartyBalances((balanceRead.data ?? []) as PartyTotals[]);
  const lines = (lineRead.data ?? []) as PartyLine[];
  // Newest first on screen; the running balance is worked out oldest first.
  const entries = partyStatement(lines).reverse();
  const capped = lines.length >= LIMIT;
  const requests = (requestRead.data ?? []) as Request[];
  const siteName = new Map(rows(siteRead.data, isSiteRow).map((s) => [s.id, s.name]));
  const money = (paise: number) => formatPaise(Number(paise));
  const bills = entries.filter((e) => e.kind === "bill");

  let photos: (Photo & { url: string })[] = [];
  let photosFailed = false;
  if (tab === "documents") {
    const wanted = [
      ["bill_id", bills.slice(0, PHOTO_RECORDS).map((e) => e.id)],
      ["request_id", requests.slice(0, PHOTO_RECORDS).map((r) => r.id)]
    ] as const;
    const filter = wanted.filter(([, ids]) => ids.length > 0).map(([column, ids]) => `${column}.in.(${ids.join(",")})`);
    if (filter.length > 0) {
      const found = await supabase
        .from("money_photos")
        .select("id, storage_path, created_at")
        .eq("org_id", org)
        .or(filter.join(","))
        .order("created_at", { ascending: false });
      const list = (found.data ?? []) as Photo[];
      const signed = list.length > 0 ? await supabase.storage.from("money-photos").createSignedUrls(list.map((p) => p.storage_path), PHOTO_URL_SECONDS) : { data: [] };
      const urlOf = new Map((signed.data ?? []).flatMap((s) => (s.signedUrl && s.path ? [[s.path, s.signedUrl] as const] : [])));
      photos = list.flatMap((p) => {
        const url = urlOf.get(p.storage_path);
        return url ? [{ ...p, url }] : [];
      });
      photosFailed = Boolean(found.error) || photos.length < list.length;
    }
  }

  const site = (siteId: string) => siteName.get(siteId) ?? "—";
  const dateColumn = { key: "date", label: t("common.date"), render: (e: Entry) => dayLabel(e.entry_date, lang) };
  const siteColumn = { key: "site", label: t("common.site"), render: (e: Entry) => site(e.site_id) };
  const noteColumn = { key: "note", label: t("cl.note"), render: (e: Entry) => e.note ?? "" };
  const amountColumn = { key: "amount", label: t("cl.amount"), numeric: true, render: (e: Entry) => money(e.credit || e.debit) };
  const statusColumn = {
    key: "status",
    label: t("common.status"),
    render: (e: Entry) => (e.cancelled || e.cancellation ? <StatusTag tone="muted">{t("cl.cancelled")}</StatusTag> : "")
  };

  return (
    <main className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:py-10">
      <div>
        <Link href={`/parties?org=${org}`} className="app-back">← {t("pp.parties")}</Link>
        <PageHead
          eyebrow={t("pp.partyEyebrow")}
          title={party.name}
          action={seesAmounts && <a href={`/payments?org=${org}&person=${id}`} className="ax-btn ax-btn-primary ax-noprint">{t("pp.pending")}</a>}
        />
      </div>
      {seesAmounts && !balanceRead.error && (
        <SummaryBar
          items={[
            { label: t("pp.credit"), value: money(total.credit_paise) },
            { label: t("pp.debit"), value: money(total.debit_paise) },
            { label: t("cl.balance"), value: money(total.balance_paise) }
          ]}
        />
      )}
      {(balanceRead.error || lineRead.error || requestRead.error) && <Notice kind="error">{t("common.loadFailed")}</Notice>}
      {!seesAmounts && <Notice kind="info">{t("money.hidden")}</Notice>}
      {capped && <Notice kind="info">{t("pp.capped", { n: LIMIT })}</Notice>}

      <Tabs label={t("pp.tabs")} current={tab} tabs={TABS.map((x) => ({ id: x, label: t(`pp.tab.${x}`), href: `/parties/${id}?org=${org}&tab=${x}` }))} />

      {tab === "statement" && seesAmounts && (
        <Card title={t("pp.tab.statement")} id="pt-statement">
          <DataTable<Entry>
            caption={t("pp.tab.statement")}
            rows={entries}
            rowKey={(e) => e.id}
            minWidth={720}
            empty={t("pp.noLines")}
            columns={[
              dateColumn,
              siteColumn,
              { key: "type", label: t("pp.type"), render: (e) => t(e.kind === "bill" ? "pp.bill" : "pp.payment") },
              { key: "credit", label: t("pp.credit"), numeric: true, render: (e) => (e.credit ? money(e.credit) : "") },
              { key: "debit", label: t("pp.debit"), numeric: true, render: (e) => (e.debit ? money(e.debit) : "") },
              // A running balance from part of the history would be wrong.
              ...(capped ? [] : [{ key: "balance", label: t("cl.balance"), numeric: true, render: (e: Entry) => money(e.balance) }]),
              noteColumn,
              statusColumn
            ]}
          />
        </Card>
      )}

      {tab === "materials" && seesAmounts && (
        <Card title={t("pp.tab.materials")} id="pt-materials">
          <p className="ax-empty mb-3">{t("pp.materialsNote")}</p>
          <DataTable<Entry> caption={t("pp.tab.materials")} rows={bills} rowKey={(e) => e.id} minWidth={600} empty={t("pp.noLines")} columns={[dateColumn, siteColumn, noteColumn, amountColumn, statusColumn]} />
        </Card>
      )}

      {tab === "payments" && seesAmounts && (
        <>
          <Card title={t("pp.tab.payments")} id="pt-payments">
            <DataTable<Entry>
              caption={t("pp.tab.payments")}
              rows={entries.filter((e) => e.kind === "payment")}
              rowKey={(e) => e.id}
              minWidth={600}
              empty={t("pp.noPaid")}
              columns={[dateColumn, siteColumn, noteColumn, amountColumn, statusColumn]}
            />
          </Card>
          <Card title={t("pp.requests")} id="pt-requests">
            <DataTable<Request>
              caption={t("pp.requests")}
              rows={requests}
              rowKey={(r) => r.id}
              minWidth={600}
              empty={t("pp.noRequests")}
              columns={[
                { key: "date", label: t("common.date"), render: (r) => formatInstant(r.requested_at, lang) },
                { key: "site", label: t("common.site"), render: (r) => site(r.site_id) },
                { key: "note", label: t("cl.note"), render: (r) => r.note ?? "" },
                { key: "amount", label: t("cl.amount"), numeric: true, render: (r) => money(r.amount_paise) },
                { key: "status", label: t("common.status"), render: (r) => t(`pp.status.${r.status}`) }
              ]}
            />
          </Card>
        </>
      )}

      {tab === "documents" && seesAmounts && (
        <Card title={t("pp.tab.documents")} id="pt-documents">
          {photosFailed && <Notice kind="error">{t("pp.photosFailed")}</Notice>}
          {photos.length === 0 ? (
            <p className="ax-empty">{t("pp.noPhotos")}</p>
          ) : (
            <ul className="ov-todo">
              {photos.map((p, i) => (
                <li key={p.id}>
                  <a href={p.url} target="_blank" rel="noreferrer" className="underline">{t("cash.photo", { n: i + 1 })}</a>
                  <span className="ax-empty">{formatInstant(p.created_at, lang)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </main>
  );
}
