"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";
import { formText } from "@/lib/workers/form";

// Labour contractors and who is in their gang (ADR-091). Plain writes under RLS
// (can_manage_sites) and the tables' own checks.

function orgFrom(form: FormData): string {
  const orgId = formText(form, "org_id", 36) ?? "";
  if (!UUID.test(orgId)) redirect("/dashboard");
  return orgId;
}

function back(orgId: string, result: string): never {
  redirect(`/workers?org=${orgId}&${result}`);
}

function errorCode(code: string | undefined): string {
  if (code === "23505") return "contractor_exists";
  if (code === "23514" || code === "22001") return "contractor_invalid";
  if (code === "42501") return "not_permitted";
  return "generic";
}

/** Adds a contractor, or renames one when the form carries its id. */
export async function saveContractor(form: FormData) {
  const orgId = orgFrom(form);
  const id = formText(form, "id", 36);
  const name = formText(form, "name", 100);
  const phone = formText(form, "phone", 20) || null;
  if (!name || (id && !UUID.test(id))) back(orgId, "error=contractor_invalid");

  const supabase = await supabaseServer();
  const table = supabase.from("labour_contractors");
  const { data, error } = await (id
    ? table.update({ name, phone }).eq("id", id).eq("org_id", orgId).select("id")
    : table.insert({ org_id: orgId, name, phone }).select("id"));
  if (error) back(orgId, `error=${errorCode(error.code)}`);
  if (!data?.length) back(orgId, "error=not_permitted");
  revalidatePath("/workers");
  back(orgId, "done=contractor_saved");
}

/** Puts the ticked workers in one gang, or in none. Past days keep their old gang. */
export async function moveToContractor(form: FormData) {
  const orgId = orgFrom(form);
  const contractorId = formText(form, "contractor_id", 36) || null;
  const ids = form.getAll("worker_id").filter((v): v is string => typeof v === "string" && UUID.test(v));
  if (contractorId && !UUID.test(contractorId)) back(orgId, "error=contractor_invalid");
  if (ids.length === 0) back(orgId, "error=contractor_no_workers");

  const supabase = await supabaseServer();
  const { data, error } = await supabase
    .from("workers")
    .update({ contractor_id: contractorId })
    .eq("org_id", orgId)
    .in("id", ids)
    .select("id");
  if (error) back(orgId, `error=${errorCode(error.code)}`);
  if (!data?.length) back(orgId, "error=not_permitted");
  revalidatePath("/workers");
  back(orgId, "done=contractor_set");
}
