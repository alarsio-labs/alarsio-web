"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { istToday } from "@/lib/attendance/time";
import { itemName, storeErrorCode, wholeNumber } from "@/lib/store/store";
import { supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";

// The office's writes to the store (#479), as the signed-in user: RLS and apply_store_movement()
// check the role and the module switch. Issue and return happen on the phone.

function field(form: FormData, key: string): string {
  const v = form.get(key);
  return typeof v === "string" ? v : "";
}

function ids(form: FormData) {
  const org = field(form, "org_id");
  const site = field(form, "site_id");
  if (!UUID.test(org) || !UUID.test(site)) redirect("/dashboard");
  return { org, site, back: `/store?org=${org}&site=${site}` };
}

export async function createItem(form: FormData) {
  const { org, site, back } = ids(form);
  const name = itemName(form.get("name"));
  const min = wholeNumber(form.get("min_quantity"), 0);
  if (name === null || min === null) redirect(`${back}&error=store_input`);

  const supabase = await supabaseServer();
  const { error } = await supabase.from("store_items").insert({ org_id: org, site_id: site, name, min_quantity: min });
  if (error) redirect(`${back}&error=${storeErrorCode(error.code)}`);
  revalidatePath("/store");
  redirect(`${back}&saved=1`);
}

export async function updateItem(form: FormData) {
  const { back } = ids(form);
  const id = field(form, "item_id");
  if (!UUID.test(id)) redirect("/dashboard");
  const name = itemName(form.get("name"));
  const min = wholeNumber(form.get("min_quantity"), 0);
  if (name === null || min === null) redirect(`${back}&error=store_input`);

  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("store_items").update({ name, min_quantity: min }).eq("id", id).select("id");
  if (error || data.length === 0) redirect(`${back}&error=${error ? storeErrorCode(error.code) : "store_forbidden"}`);
  revalidatePath("/store");
  redirect(`${back}&saved=1`);
}

/** A positive count adds stock; a negative one corrects it. */
export async function changeStock(form: FormData) {
  const { back } = ids(form);
  const item = field(form, "item_id");
  const movement = field(form, "movement_id");
  if (!UUID.test(item) || !UUID.test(movement)) redirect("/dashboard");
  const count = wholeNumber(form.get("quantity"), -100000);
  if (count === null || count === 0) redirect(`${back}&error=store_input`);

  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("apply_store_movement", {
    p_id: movement,
    p_item_id: item,
    p_kind: count > 0 ? "add" : "adjust",
    p_quantity: count,
    p_occurred_on: istToday(new Date())
  });
  if (error) redirect(`${back}&error=${storeErrorCode(error.code)}`);
  revalidatePath("/store");
  redirect(`${back}&saved=1`);
}
