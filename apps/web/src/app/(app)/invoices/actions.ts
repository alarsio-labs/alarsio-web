"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { invoiceErrorCode, parseInvoice, parseLines } from "@/lib/invoices/invoices";
import { UUID } from "@/lib/uuid";

// The web writes invoices (#482) as the signed-in user: save_client_invoice() and
// issue_client_invoice() check the role, hidden amounts and the module switch, and do the sums.

function uuid(form: FormData, key: string): string {
  const v = form.get(key);
  if (typeof v !== "string" || !UUID.test(v)) redirect("/dashboard");
  return v;
}

/** Returns only on failure, so the form keeps what was typed. */
export async function saveInvoice(form: FormData): Promise<{ error: string }> {
  const org = uuid(form, "org_id");
  const site = uuid(form, "site_id");
  const id = uuid(form, "invoice_id");
  const corrects = form.get("corrects_id");
  const invoice = parseInvoice(form, typeof corrects === "string" && UUID.test(corrects) ? corrects : null);
  const lines = parseLines(form);
  if (!invoice || !lines) return { error: "invoice_input" };

  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("save_client_invoice", { p_id: id, p_site_id: site, p_invoice: invoice, p_lines: lines });
  if (error) return { error: invoiceErrorCode(error.code) };
  revalidatePath("/invoices");
  redirect(`/invoices/${id}?org=${org}&saved=1`);
}

export async function issueInvoice(form: FormData) {
  const org = uuid(form, "org_id");
  const id = uuid(form, "invoice_id");
  const back = `/invoices/${id}?org=${org}`;

  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("issue_client_invoice", { p_id: id });
  if (error) redirect(`${back}&error=${invoiceErrorCode(error.code)}`);
  revalidatePath("/invoices");
  revalidatePath(`/invoices/${id}`);
  redirect(`${back}&saved=1`);
}
