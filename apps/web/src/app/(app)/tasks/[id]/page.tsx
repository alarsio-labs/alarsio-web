import { PendingButton } from "@/components/app/pending-button";
import type { Metadata } from "next";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { buttonClass, inputClass } from "@/components/form";
import { Card } from "@/components/app/card";
import { Notice } from "@/components/app/notice";
import { PageHead } from "@/components/app/page-head";
import { StatusTag } from "@/components/app/status-tag";
import { istStamp, istToday } from "@/lib/attendance/time";
import { t as tr, type Key, type Vars } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { readNames } from "@/lib/list/names";
import { messageFor } from "@/lib/messages";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { TASK_SELECT, type TaskRow } from "@/lib/tasks/tasks";
import { UUID } from "@/lib/uuid";
import { addComment, markDone } from "../actions";

const PHOTO_URL_SECONDS = 600;
const COMMENT_LIMIT = 200;

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await getLang(), "link.tasks") };
}

// One task with its comments and photos (#481). RLS answers nothing for a task that is not the
// reader's, and whoever reads it may comment or mark it done.
export default async function TaskPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const org = typeof query.org === "string" && UUID.test(query.org) ? query.org : null;
  if (!org) redirect("/dashboard");
  if (!UUID.test(id)) redirect(`/tasks?org=${org}`);

  const {
    data: { user }
  } = await getAuthUser();
  if (!user) redirect("/sign-in");

  const lang = await getLang();
  const t = (key: Key, vars?: Vars) => tr(lang, key, vars);
  const supabase = await supabaseServer();
  const [{ data: orgRow }, { data: on }, { data: taskData }, comments, photos] = await Promise.all([
    supabase.from("organizations").select("name").eq("id", org).maybeSingle(),
    supabase.rpc("module_enabled", { p_org_id: org, p_module: "team_tasks" }),
    supabase.from("task_list").select(TASK_SELECT).eq("org_id", org).eq("id", id).maybeSingle(),
    supabase.from("task_comments").select("id, body, author_id, created_at").eq("task_id", id).order("created_at").limit(COMMENT_LIMIT),
    supabase.from("task_photos").select("id, storage_path").eq("task_id", id).order("created_at")
  ]);
  const task = taskData as TaskRow | null;
  if (!orgRow || on !== true || !task) redirect(`/tasks?org=${org}`);

  const { data: site } = await supabase.from("site_directory").select("name").eq("id", task.site_id).maybeSingle();
  const list = (comments.data ?? []) as { id: string; body: string; author_id: string; created_at: string }[];
  const files = (photos.data ?? []) as { id: string; storage_path: string }[];
  const signed = files.length > 0 ? await supabase.storage.from("task-photos").createSignedUrls(files.map((f) => f.storage_path), PHOTO_URL_SECONDS) : { data: [] };
  const urlOf = new Map((signed.data ?? []).flatMap((s) => (s.signedUrl && s.path ? [[s.path, s.signedUrl] as const] : [])));
  // A photo saved on a phone has its row before its file, so a missing file is said, not hidden.
  const shown = files.flatMap((f) => {
    const url = urlOf.get(f.storage_path);
    return url ? [{ id: f.id, url }] : [];
  });
  const names = await readNames(supabase, org, [task.assignee_id, task.done_by, ...list.map((c) => c.author_id)]);
  const error = messageFor(query.error);
  const hidden = (
    <>
      <input type="hidden" name="org_id" value={org} />
      <input type="hidden" name="task_id" value={task.id} />
    </>
  );

  return (
    <main className="mx-auto grid max-w-3xl gap-6 px-4 py-8 sm:py-10">
      <div>
        <Link href={`/tasks?org=${org}&site=${task.site_id}`} className="app-back">← {site?.name ?? t("link.tasks")}</Link>
        <PageHead eyebrow={orgRow.name} title={task.title} />
      </div>

      {error && <Notice kind="error">{error}</Notice>}
      {(comments.error || photos.error || shown.length < files.length) && <Notice kind="error">{t("common.loadFailed")}</Notice>}
      {query.saved === "1" && !error && <Notice kind="info">{t("form.saved")}</Notice>}

      <Card>
        <div className="grid gap-2">
          <p>{t("tk.forWho", { name: names.get(task.assignee_id) ?? "" })}</p>
          <p className="ov-tags">
            {t("tk.dueOn", { date: task.due_on })}
            {task.bucket === "overdue" && <StatusTag tone="action">{t(task.days_late === 1 ? "tk.lateOne" : "tk.late", { n: task.days_late })}</StatusTag>}
          </p>
          {task.done_at ? (
            <p>{t("tk.doneBy", { name: names.get(task.done_by ?? "") ?? "", date: istToday(new Date(task.done_at)) })}</p>
          ) : (
            <form action={markDone}>
              {hidden}
              <PendingButton className={buttonClass}>{t("tk.markDone")}</PendingButton>
            </form>
          )}
        </div>
      </Card>

      {shown.length > 0 && (
        <Card title={t("tk.photos")} id="tk-photos">
          <div className="flex flex-wrap gap-3">
            {shown.map((p, i) => (
              <a key={p.id} href={p.url} target="_blank" rel="noreferrer">
                <img src={p.url} alt={t("tk.photoAlt", { n: i + 1 })} width={160} height={160} className="h-40 w-40 rounded object-cover" />
              </a>
            ))}
          </div>
        </Card>
      )}

      <Card title={t("tk.comments")} id="tk-comments">
        <ul className="grid gap-3">
          {list.map((c) => (
            <li key={c.id}>
              <span className="ax-eyebrow">{names.get(c.author_id) ?? ""} · {istStamp(c.created_at, lang)}</span>
              <p className="whitespace-pre-wrap">{c.body}</p>
            </li>
          ))}
        </ul>
        <form action={addComment} className="mt-4 grid gap-3">
          {hidden}
          <input type="hidden" name="comment_id" value={randomUUID()} />
          <textarea name="body" maxLength={1000} required rows={3} aria-label={t("tk.comment")} placeholder={t("tk.comment")} className={inputClass} />
          <PendingButton className="ax-btn ax-btn-secondary justify-self-start">{t("tk.addComment")}</PendingButton>
        </form>
      </Card>
    </main>
  );
}
