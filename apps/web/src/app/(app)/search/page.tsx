import { redirect } from "next/navigation";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";
import { searchTerm } from "@/lib/app/search";
import { isSiteRow, rows } from "@/lib/reports/rows";
import { readTab } from "@/lib/people/ledger";
import { matching, searchKinds, withSites, type SearchKind, type SearchRow, type SiteLink } from "@/lib/people/search";
import { t as tr } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { DataTable } from "@/components/app/data-table";
import { ListPage } from "@/components/app/list-page";
import { Notice } from "@/components/app/notice";
import { ActionLink } from "@/components/app/row-actions";
import { SearchForm } from "@/components/app/search-form";
import { Tabs } from "@/components/app/tabs";

// One search box for workers, labour contractors and parties (#472). Each tab reads only
// its own rows, under RLS. No index: the lists of one organisation are small.

type Worker = { id: string; code: string; full_name: string; phone: string | null };
type Contractor = { id: string; name: string; phone: string | null };
type Party = { id: string; name: string };

const LIMIT = 50;

export async function generateMetadata() {
  return { title: tr(await getLang(), "link.search") };
}

export default async function SearchPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const lang = await getLang();
  const t = (key: Parameters<typeof tr>[1], vars?: Parameters<typeof tr>[2]) => tr(lang, key, vars);
  const params = await searchParams;
  const org = params.org;
  if (typeof org !== "string" || !UUID.test(org)) redirect("/dashboard");

  const supabase = await supabaseServer();
  const {
    data: { user }
  } = await getAuthUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(`/search?org=${org}`)}`);

  const [{ data: orgRow }, { data: canManage }, { data: canWages }, { data: canSee }, siteRead] = await Promise.all([
    supabase.from("organizations").select("name").eq("id", org).maybeSingle(),
    supabase.rpc("can_manage_sites", { p_org_id: org }),
    supabase.rpc("can_view_wages", { p_org_id: org }),
    supabase.rpc("can_see_amounts", { p_org_id: org }),
    supabase.from("site_directory").select("id, name, status").eq("org_id", org)
  ]);
  if (!orgRow || (canManage !== true && canWages !== true)) redirect("/dashboard");

  const kinds = searchKinds(canWages === true);
  const tab: SearchKind = readTab(params.tab, kinds);
  const q = searchTerm(params.q);
  const pays = canWages === true && canSee === true;
  const siteName = new Map(rows(siteRead.data, isSiteRow).map((s) => [s.id, s.name]));
  const openRoster = () => supabase.from("worker_roster").select("worker_id, site_id").eq("org_id", org).is("unassigned_at", null);

  let found: SearchRow[] = [];
  let total = 0;
  let failed = false;

  if (tab === "workers") {
    let list = supabase.from("workers").select("id, code, full_name, phone", { count: "exact" }).eq("org_id", org);
    // searchTerm() leaves only letters, digits, space, - and +, so q is safe inside the filter.
    if (q) list = list.or(`code.ilike.%${q}%,full_name.ilike.%${q}%,phone.ilike.%${q}%`);
    const read = await list.order("full_name").limit(LIMIT);
    const people = (read.data ?? []) as Worker[];
    const roster = await openRoster().in("worker_id", people.map((w) => w.id));
    found = withSites(
      people.map((w) => ({ id: w.id, name: w.full_name, detail: [w.code, w.phone].filter(Boolean).join(" · ") })),
      ((roster.data ?? []) as { worker_id: string; site_id: string }[]).map((r) => ({ key: r.worker_id, site_id: r.site_id })),
      siteName
    );
    total = read.count ?? people.length;
    failed = Boolean(read.error || roster.error);
  } else if (tab === "contractors") {
    // A contractor's sites are those its workers are on now.
    const [read, members, roster] = await Promise.all([
      supabase.from("labour_contractors").select("id, name, phone").eq("org_id", org).order("name"),
      supabase.from("workers").select("id, contractor_id").eq("org_id", org).not("contractor_id", "is", null),
      openRoster()
    ]);
    const people = matching(q, (read.data ?? []) as Contractor[], (c) => [c.name, c.phone]);
    const gangOf = new Map(((members.data ?? []) as { id: string; contractor_id: string }[]).map((w) => [w.id, w.contractor_id]));
    const links: SiteLink[] = ((roster.data ?? []) as { worker_id: string; site_id: string }[]).flatMap((r) => {
      const gang = gangOf.get(r.worker_id);
      return gang ? [{ key: gang, site_id: r.site_id }] : [];
    });
    found = withSites(people.slice(0, LIMIT).map((c) => ({ id: c.id, name: c.name, detail: c.phone ?? "" })), links, siteName);
    total = people.length;
    failed = Boolean(read.error || members.error || roster.error);
  } else {
    const [read, balances] = await Promise.all([
      supabase.from("parties").select("id, name").eq("org_id", org).order("name"),
      supabase.from("party_balances").select("party_id, site_id").eq("org_id", org)
    ]);
    const people = matching(q, (read.data ?? []) as Party[], (p) => [p.name]);
    found = withSites(
      people.slice(0, LIMIT).map((p) => ({ id: p.id, name: p.name, detail: "" })),
      ((balances.data ?? []) as { party_id: string; site_id: string }[]).map((b) => ({ key: b.party_id, site_id: b.site_id })),
      siteName
    );
    total = people.length;
    failed = Boolean(read.error || balances.error);
  }

  const view = (row: SearchRow) => {
    if (tab === "workers") return `/workers/${row.id}?org=${org}`;
    if (tab === "parties") return `/parties/${row.id}?org=${org}`;
    // A project manager has no contractor page; the workers list holds the contractors.
    return canWages === true ? `/wages/contractors/${row.id}?org=${org}` : `/workers?org=${org}#wk-gangs`;
  };
  const payment = (row: SearchRow) => {
    if (tab === "workers") return `/advances?org=${org}${row.siteIds[0] ? `&site=${row.siteIds[0]}` : ""}`;
    if (tab === "parties") return `/payments?org=${org}&person=${row.id}`;
    return `/wages/contractors?org=${org}#cl-record`;
  };
  const href = (to: string) => `/search?org=${org}&tab=${to}${q ? `&q=${encodeURIComponent(q)}` : ""}`;

  return (
    <ListPage
      eyebrow={orgRow.name}
      title={t("link.search")}
      notices={failed && <Notice kind="error">{t("common.loadFailed")}</Notice>}
      filters={<SearchForm hidden={{ org, tab }} q={q} label={t("sr.label")} clearHref={`/search?org=${org}&tab=${tab}`} focus />}
    >
      <Tabs label={t("pp.tabs")} current={tab} tabs={kinds.map((k) => ({ id: k, label: t(`sr.tab.${k}`), href: href(k) }))} />
      {total > found.length && <p className="ax-empty">{t("sr.more", { n: found.length, total })}</p>}
      <DataTable<SearchRow>
        caption={t(`sr.tab.${tab}`)}
        rows={found}
        rowKey={(r) => r.id}
        minWidth={560}
        empty={t("sr.none")}
        lang={lang}
        columns={[
          { key: "name", label: t("ma.name"), render: (r) => r.name },
          ...(tab === "parties" ? [] : [{ key: "detail", label: t("sr.detail"), render: (r: SearchRow) => r.detail }]),
          { key: "sites", label: t("ma.sites"), render: (r) => r.sites || "—" },
          {
            key: "actions",
            label: t("sr.actions"),
            noPrint: true,
            render: (r) => (
              <span className="flex gap-2">
                <ActionLink icon="view" label={`${t("pp.view")} ${r.name}`} href={view(r)} />
                {pays && <ActionLink icon="payments" label={`${t("sr.payment")} ${r.name}`} href={payment(r)} />}
              </span>
            )
          }
        ]}
      />
    </ListPage>
  );
}
