"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { cleanExpenseInput } from "@/lib/cash/expense";
import type { MessageCode } from "@/lib/messages";
import { supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";

// Office-side expenses (ADR-092). Each form carries a fresh id, so a resend is a no-op.
// apply_cash_entry decides who may record, whether the add-on is on and how far back.

function uuid(form: FormData, key: string): string | null {
  const v = form.get(key);
  return typeof v === "string" && UUID.test(v) ? v : null;
}

function backTo(form: FormData): string {
  const org = uuid(form, "org_id");
  const site = uuid(form, "site_id");
  if (org === null || site === null) redirect("/dashboard");
  return `/cash?org=${org}&site=${site}`;
}

function errorCode(sqlstate: string | undefined): MessageCode {
  if (sqlstate === "42501") return "expense_forbidden";
  if (sqlstate === "PS411") return "module_off";
  if (sqlstate === "PS410") return "advance_backdated";
  if (sqlstate === "22023") return "advance_date";
  if (sqlstate === "23505" || sqlstate === "23514" || sqlstate === "55000") return "expense_rule";
  return "generic";
}

export async function addExpense(form: FormData) {
  const back = backTo(form);
  const id = uuid(form, "expense_id");
  if (id === null) redirect("/dashboard");
  const input = cleanExpenseInput({
    head: form.get("head"),
    source: form.get("source"),
    amount: form.get("amount"),
    quantity: form.get("quantity"),
    rate: form.get("rate"),
    paidOn: form.get("paid_on"),
    note: form.get("note")
  });
  if (!input.ok) redirect(`${back}&error=${input.code}`);

  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("apply_cash_entry", {
    p_id: id,
    p_site_id: uuid(form, "site_id"),
    p_entry_date: input.value.paidOn,
    p_category: "other",
    p_amount_paise: input.value.amountPaise,
    p_note: input.value.note,
    p_source: input.value.source,
    p_head: input.value.head,
    p_quantity: input.value.quantity,
    p_rate_paise: input.value.ratePaise
  });
  if (error) redirect(`${back}&error=${errorCode(error.code)}`);

  revalidatePath("/cash");
  redirect(`${back}&saved=1`);
}

// The phone cannot cancel an office entry, so the office does: a reversal of the entry itself.
export async function cancelExpense(form: FormData) {
  const back = backTo(form);
  const id = uuid(form, "reversal_id");
  const entry = uuid(form, "entry_id");
  if (id === null || entry === null) redirect("/dashboard");

  const supabase = await supabaseServer();
  const { data: original } = await supabase
    .from("cash_entries")
    .select("site_id, entry_date, amount_paise, source")
    .eq("id", entry)
    .not("head", "is", null)
    .maybeSingle();
  if (!original) redirect(`${back}&error=expense_rule`);

  const { error } = await supabase.rpc("apply_cash_entry", {
    p_id: id,
    p_site_id: original.site_id,
    p_entry_date: original.entry_date,
    p_category: "other",
    p_amount_paise: original.amount_paise,
    p_note: null,
    p_reverses_id: entry,
    p_source: original.source
  });
  if (error) redirect(`${back}&error=${errorCode(error.code)}`);

  revalidatePath("/cash");
  redirect(`${back}&saved=1`);
}
