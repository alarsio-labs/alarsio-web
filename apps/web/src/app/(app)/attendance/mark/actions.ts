"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { todayInIndia } from "@/lib/dates";
import { MARK_STATUSES, isUuid, parseMarkDate, parseMarkFilter } from "@/lib/attendance/mark";
import { searchTerm } from "@/lib/app/search";

// Marks attendance from the web. RLS (can_record_on_site) and the lock triggers
// decide; the back-date limit is asked first, as mark_all_present and sync do.

function read(form: FormData) {
  const org = form.get("org_id");
  const site = form.get("site_id");
  if (!isUuid(org) || !isUuid(site)) redirect("/dashboard");
  const date = parseMarkDate(form.get("date"), todayInIndia());
  const q = new URLSearchParams({ org, site, date, show: parseMarkFilter(form.get("show")) });
  const term = searchTerm(form.get("q"));
  if (term) q.set("q", term);
  return { org, site, date, back: `/attendance/mark?${q}` };
}

// done is where success goes; it defaults to the page the form was on.
function finish(error: { code?: string } | null, back: string, done = back): never {
  if (error?.code === "28000") redirect(`/sign-in?next=${encodeURIComponent(back)}`);
  if (error) {
    const code = error.code === "PS409" ? "locked" : error.code === "PS410" ? "window" : error.code === "42501" ? "denied" : "generic";
    redirect(`${back}&error=${code}`);
  }
  revalidatePath("/attendance");
  redirect(done);
}

export async function markAll(form: FormData) {
  const { site, date, back } = read(form);
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("mark_all_present", { p_site_id: site, p_attendance_date: date });
  finish(error, back, `${back}&saved=1`);
}

export async function markWorker(form: FormData) {
  const { org, site, date, back } = read(form);
  const worker = form.get("worker_id");
  const status = MARK_STATUSES.find((s) => s === form.get("status"));
  const hours = Number(form.get("overtime") ?? 0);
  if (!isUuid(worker) || !status || !(hours >= 0 && hours <= 8)) redirect(`${back}&error=generic`);
  const overtime_hours = status === "present" || status === "half_day" ? hours : 0;

  const supabase = await supabaseServer();
  const limit = await supabase.rpc("check_backdate_limit", { p_site_id: site, p_record_date: date });
  if (limit.error) finish(limit.error, back);

  const day = await supabase
    .from("attendance_days")
    .upsert({ org_id: org, site_id: site, attendance_date: date }, { onConflict: "site_id,attendance_date", ignoreDuplicates: true });
  if (day.error) finish(day.error, back);

  const updated = await supabase
    .from("attendance_entries")
    .update({ status, overtime_hours })
    .eq("site_id", site)
    .eq("attendance_date", date)
    .eq("worker_id", worker)
    .select("id");
  if (updated.error) finish(updated.error, back);
  if (updated.data && updated.data.length > 0) finish(null, back);

  // Nothing updated: no entry yet. A locked or forbidden one fails the insert.
  const inserted = await supabase
    .from("attendance_entries")
    .insert({ org_id: org, site_id: site, attendance_date: date, worker_id: worker, status, overtime_hours });
  finish(inserted.error, back);
}
