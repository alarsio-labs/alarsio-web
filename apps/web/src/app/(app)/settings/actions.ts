"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isAddOn } from "@/lib/modules";
import { supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";

// set_module_enabled checks the caller is the owner and that the module has a switch (ADR-092).
export async function setModuleEnabled(form: FormData) {
  const orgId = form.get("org_id");
  const addOn = form.get("module");
  const enabled = form.get("enabled");
  if (typeof orgId !== "string" || !UUID.test(orgId) || !isAddOn(addOn)) return;
  if (enabled !== "true" && enabled !== "false") return;
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("set_module_enabled", { p_org_id: orgId, p_module: addOn, p_enabled: enabled === "true" });
  // Other pages show or hide the module, so every page is read again.
  revalidatePath("/", "layout");
  if (error) redirect(`/settings?org=${orgId}&error=module_failed`);
  redirect(`/settings?org=${orgId}&saved=1`);
}

// add_expense_head checks the caller is the owner and the add-on is on.
export async function addExpenseHead(form: FormData) {
  const orgId = form.get("org_id");
  const name = form.get("name");
  if (typeof orgId !== "string" || !UUID.test(orgId) || typeof name !== "string" || !name.trim()) return;
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("add_expense_head", { p_org_id: orgId, p_name: name.trim() });
  revalidatePath("/settings");
  if (error) redirect(`/settings?org=${orgId}&error=expense_head_taken`);
  redirect(`/settings?org=${orgId}&saved=1`);
}
