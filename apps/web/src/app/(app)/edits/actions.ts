"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";

// The one write: Audit's own review record. RLS lets only the organisation's owner add it,
// and only for an event that is an edit; the source record and audit_log are not touched.
export async function markChecked(form: FormData) {
  const org = form.get("org_id");
  const audit = Number(form.get("audit_id"));
  if (typeof org !== "string" || !UUID.test(org) || !Number.isSafeInteger(audit) || audit < 1) redirect("/dashboard");
  const show = form.get("show") === "all" ? "all" : "pending";
  const page = Math.max(1, Math.floor(Number(form.get("page")) || 1));
  const back = `/edits?org=${org}&show=${show}&page=${page}`;

  const supabase = await supabaseServer();
  const { error } = await supabase.from("edit_reviews").insert({ org_id: org, audit_id: audit });
  // 23505: already checked, from another tab or a double click.
  if (error && error.code !== "23505") redirect(`${back}&error=check`);

  revalidatePath("/edits");
  redirect(`${back}&saved=1`);
}
