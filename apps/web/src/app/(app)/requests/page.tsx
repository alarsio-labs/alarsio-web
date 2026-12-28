import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ListPage } from "@/components/app/list-page";
import { Notice } from "@/components/app/notice";
import { Tabs } from "@/components/app/tabs";
import { getLang } from "@/lib/i18n/server";
import { t as tr, type Key, type Vars } from "@/lib/i18n";
import { messageFor } from "@/lib/messages";
import { requestPhotoUrls } from "@/lib/materials/photo-urls";
import { REQUEST_SELECT, requestStage, toRequestRow, type RequestRow, type RequestStage } from "@/lib/materials/requests";
import { isSiteRow, rows } from "@/lib/reports/rows";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";
import { Requests } from "../materials/requests";

const LIMIT = 500;
const STAGES: readonly RequestStage[] = ["requested", "pending", "done"];

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await getLang(), "link.requests") };
}

// Every site's material requests for the office (ADR-092, #476). Owners and project managers
// only; RLS keeps a project manager to their sites, and review_material_request() decides again.
export default async function RequestsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const org = typeof params.org === "string" && UUID.test(params.org) ? params.org : null;
  if (!org) redirect("/dashboard");

  const {
    data: { user }
  } = await getAuthUser();
  if (!user) redirect("/sign-in");

  const lang = await getLang();
  const t = (key: Key, vars?: Vars) => tr(lang, key, vars);
  const supabase = await supabaseServer();
  const [{ data: orgRow }, { data: canManage }, { data: on }, { data: siteData }, { data: requestData }] = await Promise.all([
    supabase.from("organizations").select("name").eq("id", org).maybeSingle(),
    supabase.rpc("can_manage_sites", { p_org_id: org }),
    supabase.rpc("module_enabled", { p_org_id: org, p_module: "material_requests" }),
    supabase.from("site_directory").select("id, name, status").eq("org_id", org).order("name"),
    supabase
      .from("material_requests")
      .select(`${REQUEST_SELECT}, materials(name, unit)`)
      .eq("org_id", org)
      .order("requested_at", { ascending: false })
      .limit(LIMIT)
  ]);
  if (!orgRow || canManage !== true || on !== true) redirect("/dashboard");

  const raw: unknown[] = requestData ?? [];
  const all = raw.map(toRequestRow).filter((r): r is RequestRow => r !== null);
  const materials = new Map<string, { name: string; unit: string }>();
  for (const r of raw) {
    const { material_id, materials: m } = r as { material_id: string; materials: { name: string; unit: string } | null };
    if (m) materials.set(material_id, m);
  }
  const stage = STAGES.find((s) => s === params.stage) ?? "requested";
  const shown = all.filter((r) => requestStage(r) === stage);
  const siteNames = new Map(rows(siteData, isSiteRow).map((s) => [s.id, s.name]));
  const photoUrls = await requestPhotoUrls(supabase, shown.map((r) => r.photo));
  const error = messageFor(params.error);

  return (
    <ListPage
      eyebrow={orgRow.name}
      title={t("link.requests")}
      summary={STAGES.map((s) => ({ label: t(`rq.stage.${s}`), value: String(all.filter((r) => requestStage(r) === s).length) }))}
      notices={
        <>
          {error && <Notice kind="error">{error}</Notice>}
          {params.saved === "1" && !error && <Notice kind="info">{t("form.saved")}</Notice>}
          {raw.length === LIMIT && <Notice kind="info">{t("rq.capped", { n: LIMIT })}</Notice>}
        </>
      }
      filters={<Tabs label={t("link.requests")} current={stage} tabs={STAGES.map((s) => ({ id: s, label: t(`rq.stage.${s}`), href: `/requests?org=${org}&stage=${s}` }))} />}
    >
      <Requests lang={lang} org={org} rows={shown} materials={materials} siteNames={siteNames} photoUrls={photoUrls} canReview={() => true} title={t(`rq.stage.${stage}`)} from="requests" />
    </ListPage>
  );
}
