import { redirect } from "next/navigation";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";
import { readAll } from "@/lib/app/read-all";
import { matchesText, searchTerm } from "@/lib/app/search";
import { hrefWith } from "@/lib/list/state";
import { sumPartyBalances, type PartyTotals } from "@/lib/people/ledger";
import { formatPaise } from "@/lib/wages/summary";
import { t as tr } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { DataTable } from "@/components/app/data-table";
import { ListPage } from "@/components/app/list-page";
import { Notice } from "@/components/app/notice";
import { ActionLink } from "@/components/app/row-actions";
import { SearchForm } from "@/components/app/search-form";

// Every party with its balance on the sites the caller can see (#470).

type Party = { id: string; name: string };
type Row = Party & PartyTotals;

export async function generateMetadata() {
  return { title: tr(await getLang(), "pp.parties") };
}

export default async function PartiesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const lang = await getLang();
  const t = (key: Parameters<typeof tr>[1]) => tr(lang, key);
  const params = await searchParams;
  const org = params.org;
  if (typeof org !== "string" || !UUID.test(org)) redirect("/dashboard");

  const supabase = await supabaseServer();
  const {
    data: { user }
  } = await getAuthUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(`/parties?org=${org}`)}`);

  const [{ data: orgRow }, { data: canView }, { data: canSee }, partyRead, balanceRead] = await Promise.all([
    supabase.from("organizations").select("name").eq("id", org).maybeSingle(),
    supabase.rpc("can_view_wages", { p_org_id: org }),
    supabase.rpc("can_see_amounts", { p_org_id: org }),
    readAll((from, to) => supabase.from("parties").select("id, name").eq("org_id", org).order("name").order("id").range(from, to)),
    readAll((from, to) =>
      supabase.from("party_balances").select("party_id, credit_paise, debit_paise, balance_paise").eq("org_id", org).order("party_id").order("site_id").range(from, to)
    )
  ]);
  if (!orgRow || canView !== true) redirect("/dashboard");

  const q = searchTerm(params.q);
  const seesAmounts = canSee === true;
  const byParty = new Map<string, PartyTotals[]>();
  for (const b of (balanceRead.data ?? []) as (PartyTotals & { party_id: string })[]) byParty.set(b.party_id, [...(byParty.get(b.party_id) ?? []), b]);
  const list: Row[] = ((partyRead.data ?? []) as Party[])
    .filter((p) => matchesText(q, p.name))
    .map((p) => ({ ...p, ...sumPartyBalances(byParty.get(p.id) ?? []) }));
  const total = sumPartyBalances(list);
  const page = Math.max(1, Number.parseInt(typeof params.page === "string" ? params.page : "1", 10) || 1);

  return (
    <ListPage
      eyebrow={orgRow.name}
      title={t("pp.parties")}
      summary={
        seesAmounts
          ? [
              { label: t("pp.credit"), value: formatPaise(total.credit_paise) },
              { label: t("pp.debit"), value: formatPaise(total.debit_paise) },
              { label: t("cl.balance"), value: formatPaise(total.balance_paise) }
            ]
          : undefined
      }
      notices={
        <>
          {(partyRead.error || balanceRead.error) && <Notice kind="error">{t("common.loadFailed")}</Notice>}
          {!seesAmounts && <Notice kind="info">{t("money.hidden")}</Notice>}
        </>
      }
      filters={<SearchForm hidden={{ org }} q={q} label={t("common.search")} clearHref={`/parties?org=${org}`} />}
    >
      <DataTable<Row>
        caption={t("pp.parties")}
        rows={list}
        rowKey={(p) => p.id}
        minWidth={seesAmounts ? 600 : 320}
        empty={t("pp.noParties")}
        paging={{ page, href: (n) => hrefWith("/parties", params, { page: String(n) }) }}
        lang={lang}
        columns={[
          { key: "name", label: t("ma.name"), render: (p) => p.name },
          ...(seesAmounts
            ? [
                { key: "credit", label: t("pp.credit"), numeric: true, render: (p: Row) => formatPaise(p.credit_paise) },
                { key: "debit", label: t("pp.debit"), numeric: true, render: (p: Row) => formatPaise(p.debit_paise) },
                { key: "balance", label: t("cl.balance"), numeric: true, render: (p: Row) => formatPaise(p.balance_paise) }
              ]
            : []),
          { key: "view", label: t("pp.view"), noPrint: true, render: (p) => <ActionLink icon="view" label={`${t("pp.view")} ${p.name}`} href={`/parties/${p.id}?org=${org}`} /> }
        ]}
      />
    </ListPage>
  );
}
