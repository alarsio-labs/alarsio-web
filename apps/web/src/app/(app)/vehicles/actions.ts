"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { optionalText, requiredText, rupeesToPaise } from "@/lib/subcontractors/subcontractors";
import { supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";
import { oneOf, vehicleErrorCode } from "@/lib/vehicles/vehicles";

// The office's writes for vehicles (#480), as the signed-in user: the apply_* functions check the
// role and the module switch. Days and fuel are recorded on the phone; the office can cancel them.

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

const page = (form: FormData, tab: string) => `/vehicles?org=${id(form, "org_id")}&tab=${tab}`;

function done(back: string, error?: { code?: string } | null): never {
  if (error) redirect(`${back}&error=${vehicleErrorCode(error.code)}`);
  revalidatePath("/vehicles");
  redirect(`${back}&saved=1`);
}

export async function createVehicle(form: FormData) {
  const back = page(form, "vehicles");
  const site = field(form, "site_id");
  const name = requiredText(form.get("name"), 60);
  const number = optionalText(form.get("number"), 20);
  const ownership = oneOf(form.get("ownership"), ["own", "rented"] as const);
  const rateUnit = oneOf(form.get("rate_unit"), ["day", "hour"] as const);
  const meter = oneOf(form.get("meter"), ["km", "hour"] as const);
  const party = field(form, "party_id");
  const rate = rupeesToPaise(form.get("rate"));
  if (!UUID.test(site) || name === null || number === undefined || !ownership || !rateUnit || !meter) {
    redirect(`${back}&error=vehicle_input`);
  }
  const rented = ownership === "rented";
  if (rented && (!UUID.test(party) || rate === null)) redirect(`${back}&error=vehicle_input`);

  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("apply_vehicle", {
    p_id: id(form, "vehicle_id"),
    p_site_id: site,
    p_name: name,
    p_number: number ?? "",
    p_ownership: ownership,
    p_rate_unit: rateUnit,
    p_meter: meter,
    p_party_id: rented ? party : undefined,
    p_rate_paise: rented ? (rate ?? undefined) : undefined
  });
  done(back, error);
}

/** A correction is a new row that repeats the day and quantity of the one it cancels. */
export async function cancelDay(form: FormData) {
  const back = page(form, "days");
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("apply_vehicle_day", {
    p_id: id(form, "new_id"),
    p_vehicle_id: id(form, "vehicle_id"),
    p_work_date: field(form, "work_date"),
    p_quantity: Number(field(form, "quantity")),
    p_reverses_id: id(form, "entry_id")
  });
  done(back, error);
}

export async function cancelFuel(form: FormData) {
  const back = page(form, "fuel");
  const purchase = field(form, "kind") === "purchase";
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("apply_fuel_movement", {
    p_id: id(form, "new_id"),
    p_site_id: id(form, "site_id"),
    p_kind: purchase ? "purchase" : "issue",
    p_entry_date: field(form, "entry_date"),
    p_litres: Number(field(form, "litres")),
    p_vehicle_id: purchase ? undefined : id(form, "vehicle_id"),
    p_party_id: purchase ? id(form, "party_id") : undefined,
    p_reverses_id: id(form, "entry_id")
  });
  done(back, error);
}
