import { PendingButton } from "@/components/app/pending-button";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { buttonClass, inputClass } from "@/components/form";
import { Card } from "@/components/app/card";
import { DataTable } from "@/components/app/data-table";
import { ListPage } from "@/components/app/list-page";
import { Notice } from "@/components/app/notice";
import { ActionLink } from "@/components/app/row-actions";
import { SearchForm } from "@/components/app/search-form";
import { readAll } from "@/lib/app/read-all";
import { matchesText, searchTerm } from "@/lib/app/search";
import { t as tr, type Key } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { hrefWith } from "@/lib/list/state";
import { messageFor } from "@/lib/messages";
import { SUB_SELECT, sumBalances, type Balance, type Subcontractor } from "@/lib/subcontractors/subcontractors";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";
import { formatPaise } from "@/lib/wages/summary";
import { createSubcontractor } from "./actions";

// Subcontractors with what is billed, paid and left to pay (ADR-092, #478). Money shows only to
// those who can read payments; the views give everyone else no rows.

type Row = Subcontractor & Balance;

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await getLang(), "link.subcontractors") };
}

export default async function SubcontractorsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const org = params.org;
  if (typeof org !== "string" || !UUID.test(org)) redirect("/dashboard");

  const supabase = await supabaseServer();
  const {
    data: { user }
  } = await getAuthUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(`/subcontractors?org=${org}`)}`);

  const lang = await getLang();
  const t = (key: Key) => tr(lang, key);
  const [{ data: orgRow }, { data: canManage }, { data: canView }, { data: canSee }, { data: on }, subRead, balanceRead] = await Promise.all([
    supabase.from("organizations").select("name").eq("id", org).maybeSingle(),
    supabase.rpc("can_manage_sites", { p_org_id: org }),
    supabase.rpc("can_view_wages", { p_org_id: org }),
    supabase.rpc("can_see_amounts", { p_org_id: org }),
    supabase.rpc("module_enabled", { p_org_id: org, p_module: "subcontractors" }),
    readAll((from, to) => supabase.from("subcontractors").select(SUB_SELECT).eq("org_id", org).order("name").order("id").range(from, to)),
    readAll((from, to) =>
      supabase.from("subcontractor_balances").select("subcontractor_id, billed_paise, paid_paise, balance_paise").eq("org_id", org).order("subcontractor_id").order("site_id").range(from, to)
    )
  ]);
  if (!orgRow || on !== true || (canManage !== true && canView !== true)) redirect("/dashboard");

  const seesMoney = canView === true && canSee === true;
  const q = searchTerm(params.q);
  const bySub = new Map<string, Balance[]>();
  for (const b of (balanceRead.data ?? []) as (Balance & { subcontractor_id: string })[]) {
    bySub.set(b.subcontractor_id, [...(bySub.get(b.subcontractor_id) ?? []), b]);
  }
  const list: Row[] = ((subRead.data ?? []) as Subcontractor[])
    .filter((s) => matchesText(q, s.name, s.work_types, s.phone))
    .map((s) => ({ ...s, ...sumBalances(bySub.get(s.id) ?? []) }));
  const total = sumBalances(list);
  const page = Math.max(1, Number.parseInt(typeof params.page === "string" ? params.page : "1", 10) || 1);
  const error = messageFor(params.error);
  const money = (key: keyof Balance, label: Key) => ({ key, label: t(label), numeric: true, render: (s: Row) => formatPaise(s[key]) });

  return (
    <ListPage
      eyebrow={orgRow.name}
      title={t("link.subcontractors")}
      add={canManage === true ? { href: "#sc-add", label: t("sc.add") } : undefined}
      summary={
        seesMoney
          ? [
              { label: t("sc.billed"), value: formatPaise(total.billed_paise) },
              { label: t("sc.paid"), value: formatPaise(total.paid_paise) },
              { label: t("cl.balance"), value: formatPaise(total.balance_paise) }
            ]
          : undefined
      }
      notices={
        <>
          {error && <Notice kind="error">{error}</Notice>}
          {params.saved === "1" && !error && <Notice kind="info">{t("form.saved")}</Notice>}
          {(subRead.error || balanceRead.error) && <Notice kind="error">{t("common.loadFailed")}</Notice>}
          {canSee !== true && <Notice kind="info">{t("money.hidden")}</Notice>}
        </>
      }
      filters={<SearchForm hidden={{ org }} q={q} label={t("common.search")} clearHref={`/subcontractors?org=${org}`} />}
    >
      <DataTable<Row>
        caption={t("link.subcontractors")}
        rows={list}
        rowKey={(s) => s.id}
        minWidth={seesMoney ? 720 : 420}
        empty={t("sc.empty")}
        paging={{ page, href: (n) => hrefWith("/subcontractors", params, { page: String(n) }) }}
        lang={lang}
        columns={[
          { key: "name", label: t("ma.name"), render: (s) => <Link href={`/subcontractors/${s.id}?org=${org}`} className="underline">{s.name}</Link> },
          { key: "types", label: t("sc.workTypes"), render: (s) => s.work_types ?? "" },
          { key: "phone", label: t("sc.phone"), render: (s) => s.phone ?? "" },
          ...(seesMoney ? [money("billed_paise", "sc.billed"), money("paid_paise", "sc.paid"), money("balance_paise", "cl.balance")] : []),
          { key: "view", label: t("pp.view"), noPrint: true, render: (s) => <ActionLink icon="view" label={`${t("pp.view")} ${s.name}`} href={`/subcontractors/${s.id}?org=${org}`} /> }
        ]}
      />
      {canManage === true && (
        <Card title={t("sc.add")} id="sc-add">
          <form action={createSubcontractor} className="grid max-w-md gap-3">
            <input type="hidden" name="org_id" value={org} />
            <label className="au-field-row">
              <span className="ax-eyebrow">{t("ma.name")}</span>
              <input name="name" maxLength={100} required className={inputClass} />
            </label>
            <label className="au-field-row">
              <span className="ax-eyebrow">{t("sc.phone")}</span>
              <input name="phone" type="tel" maxLength={20} className={inputClass} />
            </label>
            <label className="au-field-row">
              <span className="ax-eyebrow">{t("sc.workTypes")}</span>
              <input name="work_types" maxLength={200} className={inputClass} />
            </label>
            <PendingButton className={buttonClass}>{t("sc.add")}</PendingButton>
          </form>
        </Card>
      )}
    </ListPage>
  );
}
