"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";
import { cleanAdvanceInput } from "@/lib/advances/input";
import type { MessageCode } from "@/lib/messages";

// Payments to a labour contractor (ADR-091). Each form carries a fresh id, so a resend is a
// no-op. The database decides who may pay.

function uuid(form: FormData, key: string): string | null {
  const v = form.get(key);
  return typeof v === "string" && UUID.test(v) ? v : null;
}

function backTo(form: FormData): string {
  const org = uuid(form, "org_id");
  if (org === null) redirect("/dashboard");
  return `/wages/contractors?org=${org}`;
}

function errorCode(sqlstate: string | undefined): MessageCode {
  if (sqlstate === "42501") return "contractor_payment_forbidden";
  if (sqlstate === "23505") return "contractor_payment_exists";
  if (sqlstate === "23514" || sqlstate === "55000") return "contractor_payment_rule";
  if (sqlstate === "22023") return "advance_date";
  if (sqlstate === "PS410") return "advance_backdated";
  return "generic";
}

export async function recordPayment(form: FormData) {
  const back = backTo(form);
  const id = uuid(form, "payment_id");
  if (id === null) redirect("/dashboard");
  const contractor = uuid(form, "contractor_id");
  const site = uuid(form, "site_id");
  if (contractor === null || site === null) redirect(`${back}&error=contractor_payment_rule`);

  // The same amount, day and note rules as an advance: both are one cash payment.
  const input = cleanAdvanceInput({ amount: form.get("amount"), paidOn: form.get("paid_on"), note: form.get("note") });
  if (!input.ok) redirect(`${back}&error=${input.code}`);

  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("record_contractor_payment", {
    p_id: id,
    p_site_id: site,
    p_contractor_id: contractor,
    p_entry_date: input.value.paidOn,
    p_amount_paise: input.value.amountPaise,
    p_note: input.value.note
  });
  if (error) redirect(`${back}&error=${errorCode(error.code)}`);

  revalidatePath("/wages/contractors");
  redirect(`${back}&saved=1`);
}

// A cancel is a cash book reversal of the payment's own entry, so the cash book agrees.
export async function cancelPayment(form: FormData) {
  const back = backTo(form);
  const id = uuid(form, "reversal_id");
  const payment = uuid(form, "payment_id");
  if (id === null || payment === null) redirect("/dashboard");

  const supabase = await supabaseServer();
  const { data: original } = await supabase
    .from("contractor_payment_lines")
    .select("site_id, entry_date, amount_paise")
    .eq("id", payment)
    .maybeSingle();
  if (!original) redirect(`${back}&error=contractor_payment_rule`);

  const { error } = await supabase.rpc("apply_cash_entry", {
    p_id: id,
    p_site_id: original.site_id,
    p_entry_date: original.entry_date,
    p_category: "wages",
    p_amount_paise: original.amount_paise,
    p_note: null,
    p_reverses_id: payment,
    p_source: "office"
  });
  if (error) redirect(`${back}&error=${errorCode(error.code)}`);

  revalidatePath("/wages/contractors");
  redirect(`${back}&saved=1`);
}
