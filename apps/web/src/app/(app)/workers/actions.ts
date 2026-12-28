"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";
import { LIMITS, formText, workerErrorCode, workerFields } from "@/lib/workers/form";
import { MAX_IMPORT_ROWS, type ImportRow } from "@/lib/workers/roster-file";

export type ImportResultRow = {
  row: number;
  code: string;
  result: "created" | "updated" | "skipped" | "rejected";
  reason?: string;
};

export type ImportOutcome = { ok: true; results: ImportResultRow[] } | { ok: false; message: string };

const RESULTS = new Set(["created", "updated", "skipped", "rejected"]);

// Fields are passed as typed, never cut short: a shortened code would be a
// different worker. The database rejects values over its limits per row.
const MAX_FIELD = 500;

function cleanRow(value: unknown): ImportRow | null {
  if (typeof value !== "object" || value === null) return null;
  const o = value as Record<string, unknown>;
  const fields = ["code", "full_name", "trade", "pay_type", "phone"] as const;
  for (const k of fields) {
    const v = o[k];
    if (v !== undefined && (typeof v !== "string" || v.length > MAX_FIELD)) return null;
  }
  const str = (k: (typeof fields)[number]) => (typeof o[k] === "string" ? (o[k] as string) : "");
  const row: ImportRow = { code: str("code"), full_name: str("full_name"), trade: str("trade"), pay_type: str("pay_type") };
  const phone = str("phone");
  if (phone) row.phone = phone;
  return row;
}

function toResults(data: unknown): ImportResultRow[] {
  if (!Array.isArray(data)) return [];
  const out: ImportResultRow[] = [];
  for (const item of data) {
    if (typeof item !== "object" || item === null) continue;
    const o = item as Record<string, unknown>;
    if (typeof o.row !== "number" || typeof o.result !== "string" || !RESULTS.has(o.result)) continue;
    out.push({
      row: o.row,
      code: typeof o.code === "string" ? o.code : "",
      result: o.result as ImportResultRow["result"],
      ...(typeof o.reason === "string" ? { reason: o.reason } : {})
    });
  }
  return out;
}

type PasteRow = { full_name: string; phone: string; trade: string; pay_type: string };

// A pasted row never carries a code: the database gives the next one (ADR-055).
function cleanPasteRow(value: unknown): PasteRow | null {
  if (typeof value !== "object" || value === null) return null;
  const o = value as Record<string, unknown>;
  const { full_name, phone, trade, pay_type } = o;
  for (const v of [full_name, phone, trade, pay_type]) {
    if (typeof v !== "string" || v.length > MAX_FIELD) return null;
  }
  return { full_name, phone, trade, pay_type } as PasteRow;
}

function readList(orgId: string, rows: unknown, what: "file" | "list"): { list: unknown[] } | { message: string } {
  if (!UUID.test(orgId)) return { message: "Unknown organisation." };
  if (!Array.isArray(rows) || rows.length === 0) return { message: `The ${what} has no workers.` };
  if (rows.length > MAX_IMPORT_ROWS) return { message: `At most ${MAX_IMPORT_ROWS} workers per ${what}.` };
  return { list: rows };
}

// Sends rows to import_workers() as the signed-in user. RLS and the function's
// own checks decide what is allowed; nothing here widens that.
async function sendRows(orgId: string, rows: readonly object[], consentAttested: boolean): Promise<ImportOutcome> {
  if (consentAttested !== true) return { ok: false, message: "Confirm that each worker has agreed to the collection of their name and phone number." };

  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("import_workers", {
    p_org_id: orgId, p_rows: rows.map((row) => ({ ...row, consent_attested: true }))
  });
  if (error) {
    return {
      ok: false,
      message: error.code === "42501" ? "Only an owner or project manager can import workers." : "The import failed. Nothing was saved. Try again."
    };
  }
  revalidatePath("/workers");
  return { ok: true, results: toResults(data) };
}

// The browser has already read the file; this sends its rows.
export async function importWorkers(orgId: string, rows: unknown, consentAttested: boolean): Promise<ImportOutcome> {
  const got = readList(orgId, rows, "file");
  if ("message" in got) return { ok: false, message: got.message };
  const clean = got.list.map(cleanRow);
  if (clean.some((r) => r === null)) return { ok: false, message: "The file could not be read." };
  return sendRows(orgId, clean as ImportRow[], consentAttested);
}

// Pasted lines add new workers only: no code is sent, so none can match an old one.
export async function pasteWorkers(orgId: string, rows: unknown, consentAttested: boolean): Promise<ImportOutcome> {
  const got = readList(orgId, rows, "list");
  if ("message" in got) return { ok: false, message: got.message };
  const clean = got.list.map(cleanPasteRow);
  if (clean.some((r) => r === null)) return { ok: false, message: "The list could not be read." };
  return sendRows(orgId, clean as PasteRow[], consentAttested);
}

function backToList(orgId: string, error: string): never {
  redirect(`/workers?org=${orgId}&error=${error}`);
}

export async function addWorker(form: FormData) {
  const orgId = formText(form, "org_id", 36) ?? "";
  if (!UUID.test(orgId)) redirect("/dashboard");
  const fields = workerFields(form);
  const father = formText(form, "father_name", LIMITS.full_name);
  if (!fields || father === null) backToList(orgId, "worker_invalid");
  if (form.get("consent_attested") !== "on") backToList(orgId, "worker_consent");

  const supabase = await supabaseServer();
  // Plain insert under RLS (workers_insert: can_manage_sites) and the table's
  // own checks. No code is sent: a trigger gives the next one (ADR-055).
  const { data, error } = await supabase
    .from("workers")
    .insert({ org_id: orgId, ...fields, ...(father ? { father_name: father } : {}), consent_attested: true })
    .select("id")
    .single();
  if (error || !data) backToList(orgId, workerErrorCode(error?.code));
  revalidatePath("/workers");
  redirect(`/workers/${data.id}?org=${orgId}&done=worker_added`);
}
