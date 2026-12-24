"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";
import { cleanPaid, cleanReason, paymentErrorCode } from "@/lib/payments/input";

// The database decides who may review and what a repeat does (a repeated answer is a replay,
// not a second payment), so each action only checks the form and calls the function.

function field(form: FormData, key: string): string | null {
  const v = form.get(key);
  return typeof v === "string" ? v : null;
}

function ids(form: FormData) {
  const org = field(form, "org_id");
  const request = field(form, "request_id");
  if (org === null || request === null || !UUID.test(org) || !UUID.test(request)) redirect("/dashboard");
  return { request, back: `/payments?org=${org}` };
}

async function review(back: string, fn: string, args: Record<string, unknown>) {
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc(fn, args);
  if (error) redirect(`${back}&error=${paymentErrorCode(error.code)}`);
  revalidatePath("/payments");
  redirect(`${back}&saved=1`);
}

export async function markPaid(form: FormData) {
  const { request, back } = ids(form);
  const input = cleanPaid({ paidOn: form.get("paid_on"), source: form.get("source") });
  if (!input.ok) redirect(`${back}&error=${input.code}`);
  await review(back, "review_payment_request", {
    p_request_id: request,
    p_decision: "paid",
    p_source: input.value.source,
    p_paid_on: input.value.paidOn
  });
}

export async function declineRequest(form: FormData) {
  const { request, back } = ids(form);
  const reason = cleanReason(form.get("reason"));
  if (!reason.ok) redirect(`${back}&error=${reason.code}`);
  await review(back, "review_payment_request", { p_request_id: request, p_decision: "declined", p_reason: reason.value });
}

// An undo writes two reversing rows, one in each ledger; the request keeps its history.
export async function undoPayment(form: FormData) {
  const { request, back } = ids(form);
  await review(back, "undo_payment_request", { p_request_id: request });
}
