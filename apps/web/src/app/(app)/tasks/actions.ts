"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { commentBody, dueDate, taskErrorCode, taskTitle } from "@/lib/tasks/tasks";
import { UUID } from "@/lib/uuid";

// The web writes to team tasks (#481), as the signed-in user: create_task(), add_task_comment() and
// complete_task() check the role and the module switch.

function field(form: FormData, key: string): string {
  const v = form.get(key);
  return typeof v === "string" ? v : "";
}

function uuid(form: FormData, key: string): string {
  const v = field(form, key);
  if (!UUID.test(v)) redirect("/dashboard");
  return v;
}

export async function createTask(form: FormData) {
  const org = uuid(form, "org_id");
  const site = uuid(form, "site_id");
  const id = uuid(form, "task_id");
  const back = `/tasks?org=${org}&site=${site}`;
  const title = taskTitle(form.get("title"));
  const due = dueDate(form.get("due_on"));
  const assignee = field(form, "assignee_id");
  if (title === null || due === null || !UUID.test(assignee)) redirect(`${back}&error=task_input`);

  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("create_task", { p_id: id, p_site_id: site, p_title: title, p_assignee_id: assignee, p_due_on: due });
  if (error) redirect(`${back}&error=${taskErrorCode(error.code)}`);
  revalidatePath("/tasks");
  redirect(`${back}&saved=1`);
}

export async function addComment(form: FormData) {
  const org = uuid(form, "org_id");
  const task = uuid(form, "task_id");
  const back = `/tasks/${task}?org=${org}`;
  const body = commentBody(form.get("body"));
  if (body === null) redirect(`${back}&error=task_input`);

  const supabase = await supabaseServer();
  const id = field(form, "comment_id");
  const { error } = await supabase.rpc("add_task_comment", { p_id: UUID.test(id) ? id : randomUUID(), p_task_id: task, p_body: body });
  if (error) redirect(`${back}&error=${taskErrorCode(error.code)}`);
  revalidatePath(`/tasks/${task}`);
  redirect(`${back}&saved=1`);
}

export async function markDone(form: FormData) {
  const org = uuid(form, "org_id");
  const task = uuid(form, "task_id");
  const back = `/tasks/${task}?org=${org}`;

  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("complete_task", { p_task_id: task });
  if (error) redirect(`${back}&error=${taskErrorCode(error.code)}`);
  revalidatePath("/tasks");
  redirect(`${back}&saved=1`);
}
