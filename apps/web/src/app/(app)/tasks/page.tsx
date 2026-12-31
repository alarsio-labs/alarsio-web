import { PendingButton } from "@/components/app/pending-button";
import type { Metadata } from "next";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { buttonClass, inputClass } from "@/components/form";
import { Card } from "@/components/app/card";
import { DataTable } from "@/components/app/data-table";
import { Notice } from "@/components/app/notice";
import { PageHead } from "@/components/app/page-head";
import { StatusTag } from "@/components/app/status-tag";
import { istToday } from "@/lib/attendance/time";
import { t as tr, type Key, type Vars } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { readNames } from "@/lib/list/names";
import { messageFor } from "@/lib/messages";
import { isSiteRow, rows } from "@/lib/reports/rows";
import { siteFilter } from "@/lib/sites/filter";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { assignable, openByBucket, TASK_SELECT, type TaskRow } from "@/lib/tasks/tasks";
import { UUID } from "@/lib/uuid";
import { createTask } from "./actions";

const OPEN_LIMIT = 500;
const DONE_LIMIT = 50;
const LISTS = ["overdue", "due_today", "upcoming"] as const;

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await getLang(), "link.tasks") };
}

// Tasks by list: overdue, due today, later and done (ADR-092, #481). Any member opens it; RLS shows a
// person their own tasks, and the owner or a site's project manager every task of the site.
export default async function TasksPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const org = typeof params.org === "string" && UUID.test(params.org) ? params.org : null;
  if (!org) redirect("/dashboard");
  const siteParam = siteFilter(params.site);

  const {
    data: { user }
  } = await getAuthUser();
  if (!user) redirect("/sign-in");

  const lang = await getLang();
  const t = (key: Key, vars?: Vars) => tr(lang, key, vars);
  const supabase = await supabaseServer();
  let openQuery = supabase.from("task_list").select(TASK_SELECT).eq("org_id", org).is("done_at", null).order("due_on").limit(OPEN_LIMIT);
  let doneQuery = supabase.from("task_list").select(TASK_SELECT).eq("org_id", org).not("done_at", "is", null).order("done_at", { ascending: false }).limit(DONE_LIMIT);
  if (siteParam) {
    openQuery = openQuery.eq("site_id", siteParam);
    doneQuery = doneQuery.eq("site_id", siteParam);
  }
  const [{ data: orgRow }, { data: on }, { data: siteData }, { data: openData, error: openError }, { data: doneData, error: doneError }, { data: canReview }] = await Promise.all([
    supabase.from("organizations").select("name").eq("id", org).maybeSingle(),
    supabase.rpc("module_enabled", { p_org_id: org, p_module: "team_tasks" }),
    supabase.from("site_directory").select("id, name, status").eq("org_id", org).order("name"),
    openQuery,
    doneQuery,
    siteParam ? supabase.rpc("can_review_site", { p_site_id: siteParam }) : Promise.resolve({ data: false })
  ]);
  if (!orgRow || on !== true) redirect("/dashboard");

  const sites = rows(siteData, isSiteRow);
  const siteName = new Map(sites.map((s) => [s.id, s.name]));
  const site = siteParam ? sites.find((s) => s.id === siteParam) : undefined;
  if (siteParam && !site) redirect(`/tasks?org=${org}`);

  const open = openByBucket((openData ?? []) as TaskRow[]);
  const done = (doneData ?? []) as TaskRow[];

  // Who a new task can go to. Only asked for someone who may create one.
  const creating = Boolean(site) && canReview === true;
  const [membersRes, assignedRes] = await Promise.all([
    creating ? supabase.rpc("org_member_names", { p_org_id: org }) : Promise.resolve({ data: null }),
    creating ? supabase.from("site_assignments").select("user_id").eq("site_id", site?.id ?? "").is("unassigned_at", null) : Promise.resolve({ data: null })
  ]);
  const people = assignable((membersRes.data ?? []) as { user_id: string; full_name: string; role: string }[], (assignedRes.data ?? []) as { user_id: string }[]);
  const names = await readNames(supabase, org, [...LISTS.flatMap((l) => open[l]), ...done].map((r) => r.assignee_id));
  const error = messageFor(params.error);

  const table = (title: string, list: TaskRow[], empty: string, extra: "late" | "due" | "done") => (
    <DataTable<TaskRow>
      caption={title}
      rows={list}
      rowKey={(r) => r.id}
      minWidth={480}
      empty={empty}
      alertRow={(r) => r.bucket === "overdue"}
      columns={[
        { key: "title", label: t("tk.col.task"), render: (r) => <Link href={`/tasks/${r.id}?org=${org}`} className="underline">{r.title}</Link> },
        { key: "who", label: t("tk.col.who"), render: (r) => names.get(r.assignee_id) ?? "" },
        ...(site ? [] : [{ key: "site", label: t("common.site"), render: (r: TaskRow) => <Link href={`/tasks?org=${org}&site=${r.site_id}`} className="underline">{siteName.get(r.site_id) ?? t("common.site")}</Link> }]),
        {
          key: "when",
          label: extra === "done" ? t("tk.col.doneOn") : t("tk.col.due"),
          render: (r: TaskRow) => (
            <span className="ov-tags">
              {extra === "done" && r.done_at ? istToday(new Date(r.done_at)) : r.due_on}
              {extra === "late" && <StatusTag tone="action">{t(r.days_late === 1 ? "tk.lateOne" : "tk.late", { n: r.days_late })}</StatusTag>}
            </span>
          )
        }
      ]}
    />
  );

  return (
    <main className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:py-10">
      <div>
        {site && <Link href={`/tasks?org=${org}`} className="app-back">← {t("att.allSites")}</Link>}
        <PageHead eyebrow={orgRow.name} title={site ? site.name : t("link.tasks")} />
      </div>

      {error && <Notice kind="error">{error}</Notice>}
      {(openError || doneError) && <Notice kind="error">{t("common.loadFailed")}</Notice>}
      {params.saved === "1" && !error && <Notice kind="info">{t("form.saved")}</Notice>}

      {creating && site && (
        <Card title={t("tk.new")} id="tk-new">
          <form action={createTask} className="grid max-w-md gap-3">
            <input type="hidden" name="org_id" value={org} />
            <input type="hidden" name="site_id" value={site.id} />
            <input type="hidden" name="task_id" value={randomUUID()} />
            <label className="au-field-row">
              <span className="ax-eyebrow">{t("tk.col.task")}</span>
              <input name="title" maxLength={200} required className={inputClass} />
            </label>
            <label className="au-field-row">
              <span className="ax-eyebrow">{t("tk.col.who")}</span>
              <select name="assignee_id" required defaultValue="" className={inputClass}>
                <option value="" disabled>{t("tk.choose")}</option>
                {people.map((p) => (
                  <option key={p.user_id} value={p.user_id}>{p.full_name}</option>
                ))}
              </select>
            </label>
            <label className="au-field-row">
              <span className="ax-eyebrow">{t("tk.col.due")}</span>
              <input name="due_on" type="date" required defaultValue={istToday(new Date())} className={inputClass} />
            </label>
            <PendingButton className={buttonClass}>{t("tk.add")}</PendingButton>
          </form>
        </Card>
      )}

      <Card title={t("tk.overdue")} id="tk-overdue">{table(t("tk.overdue"), open.overdue, t("tk.overdue.empty"), "late")}</Card>
      <Card title={t("tk.dueToday")} id="tk-today">{table(t("tk.dueToday"), open.due_today, t("tk.dueToday.empty"), "due")}</Card>
      <Card title={t("tk.upcoming")} id="tk-upcoming">{table(t("tk.upcoming"), open.upcoming, t("tk.upcoming.empty"), "due")}</Card>
      <Card title={t("tk.done")} id="tk-done">{table(t("tk.done"), done, t("tk.done.empty"), "done")}</Card>

      {!site && (
        <Card title={t("ma.sites")} id="tk-sites">
          <DataTable
            caption={t("ma.sites")}
            rows={sites}
            rowKey={(s) => s.id}
            minWidth={280}
            empty={t("ma.noSites")}
            columns={[{ key: "name", label: t("common.site"), render: (s) => <Link href={`/tasks?org=${org}&site=${s.id}`} className="underline">{s.name}</Link> }]}
          />
        </Card>
      )}
    </main>
  );
}
