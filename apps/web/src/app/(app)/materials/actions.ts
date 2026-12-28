"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";
import { cleanMaterialInput, materialErrorCode } from "@/lib/materials/input";
import { requestErrorCode } from "@/lib/materials/requests";
import { parseDestination, subItemName, voucherErrorCode } from "@/lib/materials/vouchers";

// The only writes the materials page makes, to the materials table as the
// signed-in user. RLS decides who may (can_manage_sites, plus has_site_access
// for a new one), the CHECKs hold the limits, and nothing here widens that.
// Only the name and the low-stock level can change once a material exists:
// the unit, the site and the organisation are fixed (ADR-015), and the update
// grant covers only those two columns.

function field(form: FormData, key: string): string | null {
  const v = form.get(key);
  return typeof v === "string" ? v : null;
}

function ids(form: FormData) {
  const org = field(form, "org_id");
  const site = field(form, "site_id");
  if (org === null || site === null || !UUID.test(org) || !UUID.test(site)) redirect("/dashboard");
  return { org, site, back: `/materials?org=${org}&site=${site}` };
}

export async function createMaterial(form: FormData) {
  const { org, site, back } = ids(form);

  const input = cleanMaterialInput(
    { name: form.get("name"), unit: form.get("unit"), threshold: form.get("threshold") },
    { unit: true },
  );
  if (!input.ok) redirect(`${back}&error=${input.code}`);

  const supabase = await supabaseServer();
  // A sub-item (#477) takes its parent's name in front, and the parent must be on this site.
  const parent = field(form, "parent_id");
  let name = input.value.name;
  if (parent) {
    if (!UUID.test(parent)) redirect("/dashboard");
    const { data } = await supabase.from("materials").select("name").eq("id", parent).eq("site_id", site).maybeSingle();
    if (!data) redirect(`${back}&error=material_not_found`);
    name = Array.from(subItemName(data.name, name)).slice(0, 120).join("").trim();
  }
  const { error } = await supabase.from("materials").insert({
    ...(parent ? { parent_id: parent } : {}),
    org_id: org,
    site_id: site,
    name,
    unit: input.value.unit,
    low_stock_threshold: input.value.threshold,
  });
  if (error) redirect(`${back}&error=${materialErrorCode(error.code)}`);

  revalidatePath("/materials");
  redirect(`${back}&saved=1`);
}

export async function updateMaterial(form: FormData) {
  const { back } = ids(form);
  const id = field(form, "material_id");
  if (id === null || !UUID.test(id)) redirect("/dashboard");

  // The unit is never read: it is fixed once the material exists.
  const input = cleanMaterialInput({ name: form.get("name"), threshold: form.get("threshold") }, { unit: false });
  if (!input.ok) redirect(`${back}&error=${input.code}`);

  const supabase = await supabaseServer();
  const { data, error } = await supabase
    .from("materials")
    .update({ name: input.value.name, low_stock_threshold: input.value.threshold })
    .eq("id", id)
    .select("id");
  if (error) redirect(`${back}&error=${materialErrorCode(error.code)}`);
  // RLS hides a row the caller may not edit, so an update that matched nothing
  // reads as "changed zero rows", not as an error.
  if (!Array.isArray(data) || data.length === 0) redirect(`${back}&error=material_not_found`);

  revalidatePath("/materials");
  redirect(`${back}&saved=1`);
}

// A debit voucher (#477). apply_material_voucher() checks the caller on both sites and moves the
// stock; the id comes from the form, so a double submit is one voucher.
export async function sendMaterial(form: FormData) {
  const { back } = ids(form);
  const id = field(form, "voucher_id");
  const material = field(form, "material_id");
  const destination = parseDestination(field(form, "destination"), (s) => UUID.test(s));
  const quantity = Number(field(form, "quantity"));
  const date = field(form, "occurred_on");
  if (id === null || !UUID.test(id) || material === null || !UUID.test(material)) redirect("/dashboard");
  if (!destination || !(quantity > 0) || !date) redirect(`${back}&error=voucher_input`);

  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("apply_material_voucher", {
    p_id: id,
    p_material_id: material,
    p_quantity: quantity,
    p_occurred_on: date,
    p_note: field(form, "note")?.trim() || undefined,
    ...destination,
  });
  if (error) redirect(`${back}&error=${voucherErrorCode(error.code)}`);

  revalidatePath("/materials");
  redirect(`${back}&saved=1`);
}

export async function cancelVoucher(form: FormData) {
  const { back } = ids(form);
  const id = field(form, "voucher_id");
  const voucher = field(form, "reverses_id");
  if (id === null || !UUID.test(id) || voucher === null || !UUID.test(voucher)) redirect("/dashboard");

  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("cancel_material_voucher", { p_id: id, p_voucher_id: voucher });
  if (error) redirect(`${back}&error=${voucherErrorCode(error.code)}`);

  revalidatePath("/materials");
  redirect(`${back}&saved=1`);
}

// The owner or a project manager on the site approves, marks sent or rejects a supervisor's request
// (ADR-063, #476). review_material_request() checks the caller and the reason itself. Approving
// moves no stock, and a request is never updated from here.
export async function reviewMaterialRequest(form: FormData) {
  const { org, back: sitePage } = ids(form);
  const back = field(form, "from") === "requests" ? `/requests?org=${org}` : sitePage;
  const request = field(form, "request_id");
  const decision = field(form, "decision");
  if (request === null || !UUID.test(request)) redirect("/dashboard");
  if (decision !== "approved" && decision !== "sent" && decision !== "rejected") redirect("/dashboard");

  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("review_material_request", {
    p_request_id: request,
    p_decision: decision,
    p_reason: decision === "rejected" ? field(form, "reason") : null
  });
  if (error) redirect(`${back}&error=${requestErrorCode(error.code)}`);

  revalidatePath("/materials");
  revalidatePath("/requests");
  redirect(`${back}&saved=1`);
}
