"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { cleanDay } from "@/lib/advances/input";
import { optionalText, requiredText, rupeesToPaise, subcontractorErrorCode, workQuantity } from "@/lib/subcontractors/subcontractors";
import { supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";

// The office's writes for subcontractors (#478), as the signed-in user: RLS and the apply_*
// functions check the role and the module switch. Work done is recorded on the phone.

function field(form: FormData, key: string): string {
  const v = form.get(key);
  return typeof v === "string" ? v : "";
}

/** An id from a hidden field; anything else means the form was not ours. */
function id(form: FormData, key: string): string {
  const v = field(form, key);
  if (!UUID.test(v)) redirect("/dashboard");
  return v;
}

function target(form: FormData, tab: string) {
  const org = id(form, "org_id");
  const sub = id(form, "subcontractor_id");
  return { org, sub, back: `/subcontractors/${sub}?org=${org}&tab=${tab}` };
}

function done(back: string, error?: { code?: string } | null): never {
  if (error) redirect(`${back}&error=${subcontractorErrorCode(error.code)}`);
  revalidatePath("/subcontractors");
  redirect(`${back}&saved=1`);
}

function details(form: FormData) {
  const name = requiredText(form.get("name"), 100);
  const phone = optionalText(form.get("phone"), 20);
  const workTypes = optionalText(form.get("work_types"), 200);
  return name === null || phone === undefined || workTypes === undefined ? null : { name, phone, work_types: workTypes };
}

export async function createSubcontractor(form: FormData) {
  const org = id(form, "org_id");
  const back = `/subcontractors?org=${org}`;
  const row = details(form);
  if (!row) redirect(`${back}&error=subcontractor_input`);

  const supabase = await supabaseServer();
  const { error } = await supabase.from("subcontractors").insert({ org_id: org, ...row });
  done(back, error);
}

export async function updateSubcontractor(form: FormData) {
  const { sub, back } = target(form, "details");
  const row = details(form);
  if (!row) redirect(`${back}&error=subcontractor_input`);

  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("subcontractors").update(row).eq("id", sub).select("id");
  // Under RLS a refused update changes no row and raises nothing.
  done(back, error ?? (data.length === 0 ? { code: "42501" } : null));
}

export async function createWorkOrder(form: FormData) {
  const { sub, back } = target(form, "orders");
  const site = field(form, "site_id");
  const workType = requiredText(form.get("work_type"), 80);
  const quantity = workQuantity(form.get("quantity"));
  const unit = requiredText(form.get("unit"), 20);
  const rate = rupeesToPaise(form.get("rate"));
  if (!UUID.test(site) || workType === null || quantity === null || unit === null || rate === null) {
    redirect(`${back}&error=subcontractor_input`);
  }

  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("apply_work_order", {
    p_id: id(form, "order_id"),
    p_site_id: site,
    p_subcontractor_id: sub,
    p_work_type: workType,
    p_quantity: quantity,
    p_unit: unit,
    p_rate_paise: rate
  });
  done(back, error);
}

/** A correction is a new row that repeats the day and quantity of the one it cancels. */
export async function cancelWork(form: FormData) {
  const { back } = target(form, "work");
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("apply_work_entry", {
    p_id: id(form, "new_id"),
    p_work_order_id: id(form, "work_order_id"),
    p_entry_date: field(form, "entry_date"),
    p_quantity: Number(field(form, "quantity")),
    p_reverses_id: id(form, "entry_id")
  });
  done(back, error);
}

export async function recordPayment(form: FormData) {
  const { sub, back } = target(form, "payments");
  const site = field(form, "site_id");
  const date = cleanDay(form.get("entry_date"), new Date());
  const amount = rupeesToPaise(form.get("amount"));
  const note = optionalText(form.get("note"), 300);
  if (!UUID.test(site) || date === null || amount === null || note === undefined) redirect(`${back}&error=subcontractor_input`);

  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("record_subcontractor_payment", {
    p_id: id(form, "payment_id"),
    p_site_id: site,
    p_subcontractor_id: sub,
    p_entry_date: date,
    p_amount_paise: amount,
    p_note: note ?? undefined
  });
  done(back, error);
}

/** A payment is a cash book entry, so it is cancelled there. */
export async function cancelPayment(form: FormData) {
  const { back } = target(form, "payments");
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("apply_cash_entry", {
    p_id: id(form, "new_id"),
    p_site_id: id(form, "site_id"),
    p_entry_date: field(form, "entry_date"),
    p_category: "other",
    p_amount_paise: Number(field(form, "amount_paise")),
    p_reverses_id: id(form, "payment_id"),
    p_source: "office"
  });
  done(back, error);
}
