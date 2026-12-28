"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";
import { cleanUnit, cleanWorkItem, workErrorCode } from "@/lib/work/input";

// Daily Reporting's writes to site_work_items, as the signed-in user. RLS decides who may
// (can_manage_site, not on an archived site); nothing is ever deleted, only closed.

function ids(form: FormData) {
  const org = String(form.get("org_id"));
  const site = String(form.get("site_id"));
  if (!UUID.test(org) || !UUID.test(site)) redirect("/dashboard");
  return { org, site, back: `/sites/${site}/details?org=${org}` };
}

const itemInput = (form: FormData) =>
  cleanWorkItem({ name: form.get("name"), target: form.get("target"), start: form.get("start"), end: form.get("end") });

function done(site: string, back: string): never {
  revalidatePath(`/sites/${site}/details`);
  redirect(`${back}&saved=1`);
}

export async function addWorkItem(form: FormData) {
  const { org, site, back } = ids(form);
  const input = itemInput(form);
  if (!input.ok) redirect(`${back}&error=${input.code}`);
  const unit = cleanUnit(form.get("unit"));
  if (!unit.ok) redirect(`${back}&error=${unit.code}`);

  const supabase = await supabaseServer();
  const { error } = await supabase
    .from("site_work_items")
    .insert({ org_id: org, site_id: site, unit: unit.value, ...input.value });
  if (error) redirect(`${back}&error=${workErrorCode(error.code)}`);
  done(site, back);
}

async function change(form: FormData, values: Record<string, unknown>) {
  const { site, back } = ids(form);
  const item = String(form.get("item_id"));
  if (!UUID.test(item)) redirect("/dashboard");

  const supabase = await supabaseServer();
  const { data, error } = await supabase
    .from("site_work_items")
    .update(values)
    .eq("id", item)
    .eq("site_id", site)
    .select("id");
  if (error) redirect(`${back}&error=${workErrorCode(error.code)}`);
  // RLS hides a row the caller may not edit, so nothing changed reads as 0 rows.
  if (!data?.length) redirect(`${back}&error=work_forbidden`);
  done(site, back);
}

export async function updateWorkItem(form: FormData) {
  const input = itemInput(form);
  if (!input.ok) redirect(`${ids(form).back}&error=${input.code}`);
  await change(form, input.value);
}

export async function setWorkClosed(form: FormData) {
  await change(form, { closed: form.get("closed") === "true" });
}
