import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";
import { isSiteRow } from "@/lib/reports/rows";
import { isRosterNameRow, strictRows } from "@/lib/overview/rows";
import { toMemberName } from "@/lib/sites/assignments";
import { describeEdit, isEditRow, isReport, isRevision, type Edit, type EditRow, type Lookups } from "@/lib/edits/rows";
import { dayLabel } from "@/lib/app/dates";
import { istStamp } from "@/lib/attendance/time";
import { t as tr, type Key } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { Button } from "@/components/app/button";
import { Card } from "@/components/app/card";
import { DataTable } from "@/components/app/data-table";
import { Notice } from "@/components/app/notice";
import { PageHead } from "@/components/app/page-head";
import { StatusTag } from "@/components/app/status-tag";
import { markChecked } from "./actions";

const PAGE = 50;

export async function generateMetadata() {
  return { title: tr(await getLang(), "link.edits") };
}

export default async function EditsPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const lang = await getLang();
  const t = (key: Parameters<typeof tr>[1], vars?: Parameters<typeof tr>[2]) => tr(lang, key, vars);
  const params = await searchParams;
  const org = params.org;
  if (typeof org !== "string" || !UUID.test(org)) redirect("/dashboard");
  const show = params.show === "all" ? "all" : "pending";
  const page = Math.max(1, Math.floor(Number(params.page) || 1));

  const supabase = await supabaseServer();
  const {
    data: { user }
  } = await getAuthUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(`/edits?org=${org}`)}`);

  // Owner only. This check only sends others home; RLS on audit_log is the boundary.
  const { data: isOwner } = await supabase.rpc("is_org_owner", { p_org_id: org });
  if (isOwner !== true) redirect("/dashboard");

  // One row past the page says whether there are older ones.
  let query = supabase
    .from("edit_review_queue")
    .select("audit_id, table_name, row_id, actor_id, occurred_at, site_id, old_data, new_data, checked_by, checked_at")
    .eq("org_id", org)
    .order("audit_id", { ascending: false })
    .range((page - 1) * PAGE, page * PAGE);
  if (show === "pending") query = query.is("checked_at", null);

  const [queueRes, siteRes, memberRes] = await Promise.all([
    query,
    supabase.from("site_directory").select("id, name, status").eq("org_id", org),
    supabase.rpc("org_member_names", { p_org_id: org })
  ]);
  const found = strictRows(queueRes.data, isEditRow);
  const list = (found ?? []).slice(0, PAGE);

  // Only what the rows on this page name.
  const ids = (table: EditRow["table_name"], field: string) => [
    ...new Set(list.filter((r) => r.table_name === table).map((r) => String(r.new_data[field])))
  ];
  const workerIds = [...ids("attendance_entries", "worker_id"), ...ids("worker_advances", "worker_id")];
  const materialIds = ids("material_transactions", "material_id");
  const reportIds = ids("daily_report_revisions", "report_id");
  const reportSites = [...new Set(list.filter((r) => r.table_name === "daily_report_revisions").map((r) => r.site_id))];
  const none = { data: [], error: null };

  const [workerRes, materialRes, revisionRes, reportRes, itemRes] = await Promise.all([
    workerIds.length === 0 ? none : supabase.from("worker_roster").select("worker_id, name").eq("org_id", org).in("worker_id", workerIds),
    materialIds.length === 0 ? none : supabase.from("material_balances").select("material_id, name, unit").in("material_id", materialIds),
    reportIds.length === 0
      ? none
      : supabase
          .from("daily_report_revisions")
          .select("id, report_id, revision_no, headcount, serious_blocker, safety_incident, work_quantities")
          .in("report_id", reportIds),
    reportIds.length === 0
      ? none
      : supabase
          .from("daily_report_status")
          .select("id, report_date, headcount, serious_blocker, safety_incident, work_quantities")
          .in("id", reportIds),
    reportSites.length === 0 ? none : supabase.from("site_work_progress").select("id, name, unit").in("site_id", reportSites)
  ]);

  const workers = strictRows(workerRes.data, isRosterNameRow);
  const revisions = strictRows(revisionRes.data, isRevision);
  const reports = strictRows(reportRes.data, isReport);
  // A failed read must not look like an empty queue, or an edit with no values.
  const failed =
    [queueRes, siteRes, memberRes, workerRes, materialRes, revisionRes, reportRes, itemRes].some((r) => r.error) ||
    found === null || workers === null || revisions === null || reports === null;

  const named = (data: unknown, key: "id" | "material_id") =>
    new Map(((data ?? []) as Record<string, string>[]).map((m) => [String(m[key]), { name: String(m.name), unit: String(m.unit) }]));
  const look: Lookups = {
    workers: new Map((workers ?? []).map((w) => [w.worker_id, w.name])),
    materials: named(materialRes.data, "material_id"),
    workItems: named(itemRes.data, "id"),
    revisions: revisions ?? [],
    reports: new Map((reports ?? []).map((r) => [r.id, r]))
  };
  const siteName = new Map((strictRows(siteRes.data, isSiteRow) ?? []).map((s) => [s.id, s.name]));
  const members = Array.isArray(memberRes.data) ? memberRes.data.map(toMemberName).filter((m) => m !== null) : [];
  const memberName = new Map(members.map((m) => [m.user_id, m.full_name]));
  const who = (id: string) => memberName.get(id) || t("ed.member");

  type Item = { row: EditRow; edit: Edit };
  const items: Item[] = list.map((row) => ({ row, edit: describeEdit(row, look, t) }));
  const href = (s: string, p: number) => `/edits?org=${org}&show=${s}&page=${p}`;
  const values = ({ edit }: Item, side: "before" | "after") =>
    edit.changes.map((c, i) => (
      <div key={i}>
        {c.what}: {c[side]}
      </div>
    ));
  const note = (key: Key | null) => (key ? <div>{t(key)}</div> : null);

  return (
    <main className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:py-10">
      <PageHead
        title={t("link.edits")}
        aside={
          <nav className="ax-seg" aria-label={t("ed.show")}>
            <a href={href("pending", 1)} className="ax-seg-item" aria-current={show === "pending" ? "page" : undefined}>
              {t("status.pending")}
            </a>
            <a href={href("all", 1)} className="ax-seg-item" aria-current={show === "all" ? "page" : undefined}>
              {t("common.all")}
            </a>
          </nav>
        }
      />
      {params.error === "check" && <Notice kind="error">{t("ed.checkFailed")}</Notice>}
      {params.saved === "1" && !params.error && <Notice kind="info">{t("form.saved")}</Notice>}
      {failed ? (
        <Notice kind="error">{t("ed.loadFailed")}</Notice>
      ) : (
        <>
          <p className="ax-empty">{t("ed.note")}</p>
          <Card title={t("link.edits")} id="ed-list">
            <DataTable<Item>
              caption={t("link.edits")}
              rows={items}
              rowKey={(i) => String(i.row.audit_id)}
              minWidth={900}
              empty={t(show === "pending" ? "ed.empty.pending" : "ed.empty.all")}
              columns={[
                {
                  key: "edit",
                  label: t("ed.col.edit"),
                  render: ({ edit }) => (
                    <>
                      {t(edit.kind)}
                      {edit.subject && ` · ${edit.subject}`}
                      {edit.recordDate && <div className="ov-site-status">{t("ed.for", { date: dayLabel(edit.recordDate, lang) })}</div>}
                      {edit.reportId && (
                        <div>
                          <Link href={`/reports/${edit.reportId}?org=${org}`} className="underline">{t("ed.open")}</Link>
                        </div>
                      )}
                    </>
                  )
                },
                { key: "site", label: t("common.site"), render: ({ row }) => siteName.get(row.site_id) ?? t("common.site") },
                {
                  key: "by",
                  label: t("ed.col.by"),
                  render: ({ row }) => (
                    <>
                      {who(row.actor_id)}
                      <div className="ov-site-status">{istStamp(row.occurred_at, lang)}</div>
                    </>
                  )
                },
                { key: "before", label: t("ed.col.before"), render: (i) => values(i, "before") },
                {
                  key: "after",
                  label: t("ed.col.after"),
                  render: (i) => (
                    <>
                      {values(i, "after")}
                      {note(i.edit.note)}
                    </>
                  )
                },
                {
                  key: "status",
                  label: t("common.status"),
                  render: ({ row }) =>
                    row.checked_at ? (
                      <>
                        <StatusTag tone="ink">Checked</StatusTag>
                        <div className="ov-site-status">
                          {t("ed.checkedBy", { name: who(row.checked_by ?? ""), when: istStamp(row.checked_at, lang) })}
                        </div>
                      </>
                    ) : (
                      <form action={markChecked} className="grid justify-items-start gap-2">
                        <input type="hidden" name="org_id" value={org} />
                        <input type="hidden" name="audit_id" value={row.audit_id} />
                        <input type="hidden" name="show" value={show} />
                        <input type="hidden" name="page" value={page} />
                        <StatusTag tone="action">Pending</StatusTag>
                        <Button type="submit" variant="secondary">{t("ed.check")}</Button>
                      </form>
                    )
                }
              ]}
            />
          </Card>
          <p className="flex gap-4">
            {page > 1 && <Link href={href(show, page - 1)} className="underline">{t("ed.newer")}</Link>}
            {(found?.length ?? 0) > PAGE && <Link href={href(show, page + 1)} className="underline">{t("ed.older")}</Link>}
          </p>
        </>
      )}
    </main>
  );
}
