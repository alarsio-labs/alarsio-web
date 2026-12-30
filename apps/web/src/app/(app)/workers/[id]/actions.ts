"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { todayInIndia } from "@/lib/dates";
import type { MessageCode } from "@/lib/messages";
import { supabaseServer } from "@/lib/supabase/server";
import { DOCUMENT_BUCKET, documentFields } from "@/lib/workers/documents";
import { LIMITS, UUID, formText, parseDate, parseRate, rateDateWindow, workerErrorCode, workerFields } from "@/lib/workers/form";
import { removeDocument } from "./remove-document";

// Every action runs as the signed-in user. RLS, column grants and the
// database's own checks decide; these only shape input and pick a message.
// Under RLS a forbidden update touches 0 rows without an error: that, and only
// that, is reported as "not allowed".

type Ids = { orgId: string; workerId: string };

function ids(form: FormData): Ids {
  const orgId = formText(form, "org_id", 36) ?? "";
  const workerId = formText(form, "worker_id", 36) ?? "";
  if (!UUID.test(orgId) || !UUID.test(workerId)) redirect("/dashboard");
  return { orgId, workerId };
}

function back({ orgId, workerId }: Ids, outcome: { error: MessageCode } | { done: string }): never {
  const q = "error" in outcome ? `error=${outcome.error}` : `done=${outcome.done}`;
  redirect(`/workers/${workerId}?org=${orgId}&${q}`);
}

export async function saveWorker(form: FormData) {
  const at = ids(form);
  const fields = workerFields(form);
  const status = formText(form, "status", 10);
  const father = formText(form, "father_name", LIMITS.full_name);
  if (!fields || father === null || (status !== "active" && status !== "inactive")) back(at, { error: "worker_invalid" });

  const supabase = await supabaseServer();
  const { data, error } = await supabase
    .from("workers")
    .update({ ...fields, father_name: father || null, status, consent_attested: form.get("consent_attested") === "on" })
    .eq("id", at.workerId)
    .select("id");
  if (error) back(at, { error: workerErrorCode(error.code) });
  if (!data || data.length === 0) back(at, { error: "not_permitted" });

  // An inactive worker holds no open site assignment, as anonymize_worker
  // already does, so no reader has to tell a stale roster row apart.
  if (status === "inactive") {
    const { error: closeError } = await supabase
      .from("worker_site_assignments")
      .update({ unassigned_at: new Date().toISOString() })
      .eq("worker_id", at.workerId)
      .is("unassigned_at", null);
    if (closeError) back(at, { error: workerErrorCode(closeError.code) });
  }
  revalidatePath("/workers");
  back(at, { done: "worker_saved" });
}

export async function addRate(form: FormData) {
  const at = ids(form);
  const rate = parseRate(formText(form, "rate", 20) ?? "");
  if (rate === null) back(at, { error: "rate_invalid" });
  const from = parseDate(formText(form, "effective_from", 10) ?? "", rateDateWindow(todayInIndia()));
  if (from === null) back(at, { error: "rate_date" });

  const supabase = await supabaseServer();
  const { error } = await supabase
    .from("worker_wage_rates")
    .insert({ org_id: at.orgId, worker_id: at.workerId, rate, effective_from: from });
  if (error) {
    back(at, {
      error:
        error.code === "23505" ? "rate_same_day"
          : error.code === "23514" ? "rate_invalid"
          : error.code === "42501" ? "not_permitted"
          : "generic"
    });
  }
  back(at, { done: "rate_added" });
}

export async function assignToSite(form: FormData) {
  const at = ids(form);
  const siteId = formText(form, "site_id", 36) ?? "";
  if (!UUID.test(siteId)) back(at, { error: "generic" });

  const supabase = await supabaseServer();
  const { error } = await supabase
    .from("worker_site_assignments")
    .insert({ org_id: at.orgId, worker_id: at.workerId, site_id: siteId });
  if (error) {
    back(at, {
      error:
        error.code === "23505" ? "assign_duplicate"
          : error.code === "55000" ? "assign_blocked"
          : error.code === "42501" ? "not_permitted"
          : "generic"
    });
  }
  back(at, { done: "assigned" });
}

export async function unassign(form: FormData) {
  const at = ids(form);
  const assignmentId = formText(form, "assignment_id", 36) ?? "";
  if (!UUID.test(assignmentId)) back(at, { error: "generic" });

  const supabase = await supabaseServer();
  // The server stamps the real time and the caller (wsa_stamp_unassign).
  // Filtered by worker too, so an id posted from another worker's page is a no-op.
  const { data, error } = await supabase
    .from("worker_site_assignments")
    .update({ unassigned_at: new Date().toISOString() })
    .eq("id", assignmentId)
    .eq("worker_id", at.workerId)
    .is("unassigned_at", null)
    .select("id");
  if (error) back(at, { error: workerErrorCode(error.code) });
  if (!data || data.length === 0) back(at, { error: "not_permitted" });
  back(at, { done: "unassigned" });
}

export async function anonymize(form: FormData) {
  const at = ids(form);
  if (form.get("confirm") !== "yes") back(at, { error: "generic" });
  const supabase = await supabaseServer();
  // Documents go with the personal details. RLS shows them to the owner only; anyone
  // else is refused by the database while any remain (ADR-095 E8).
  const { data: documents, error: listError } = await supabase.from("worker_documents").select("id").eq("worker_id", at.workerId);
  if (listError) back(at, { error: "generic" });
  for (const document of documents ?? []) {
    if (!(await removeDocument(supabase, document.id))) back(at, { error: "doc_failed" });
  }
  const { error } = await supabase.rpc("anonymize_worker", { p_worker_id: at.workerId });
  if (error) back(at, { error: error.code === "42501" ? "not_permitted" : error.code === "55006" ? "worker_has_documents" : "generic" });
  revalidatePath("/workers");
  back(at, { done: "anonymized" });
}

// Back to the Documents tab rather than Details.
function toDocuments({ orgId, workerId }: Ids, query: `error=${MessageCode}` | `done=${string}`): never {
  redirect(`/workers/${workerId}?org=${orgId}&tab=documents&${query}`);
}

export async function addDocument(form: FormData) {
  const at = ids(form);
  const fields = documentFields(form);
  if (!fields) toDocuments(at, "error=doc_invalid");

  const supabase = await supabaseServer();
  // The row comes first: Storage takes a file only when a row names its path.
  const id = crypto.randomUUID();
  const path = `${at.orgId}/${at.workerId}/${id}.${fields.extension}`;
  const { error } = await supabase.from("worker_documents").insert({
    id,
    org_id: at.orgId,
    worker_id: at.workerId,
    kind: fields.kind,
    last4: fields.last4,
    storage_path: path,
    size_bytes: fields.file.size,
    content_type: fields.file.type,
    consent_attested: true
  });
  if (error) toDocuments(at, `error=${error.code === "23505" ? "doc_exists" : error.code === "42501" ? "not_permitted" : "doc_failed"}`);

  const { error: fileError } = await supabase.storage.from(DOCUMENT_BUCKET).upload(path, fields.file, { contentType: fields.file.type });
  if (fileError) {
    await removeDocument(supabase, id);
    toDocuments(at, "error=doc_failed");
  }
  toDocuments(at, "done=doc_added");
}

export async function deleteDocument(form: FormData) {
  const at = ids(form);
  const documentId = formText(form, "document_id", 36) ?? "";
  if (form.get("confirm") !== "yes" || !UUID.test(documentId)) toDocuments(at, "error=doc_failed");
  const removed = await removeDocument(await supabaseServer(), documentId);
  toDocuments(at, removed ? "done=doc_deleted" : "error=doc_failed");
}
