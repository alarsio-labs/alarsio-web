import type { supabaseServer } from "@/lib/supabase/server";
import { DOCUMENT_BUCKET } from "@/lib/workers/documents";

/** The file first, then the row: the database refuses the row while the file exists (ADR-095 E8). */
export async function removeDocument(supabase: Awaited<ReturnType<typeof supabaseServer>>, documentId: string): Promise<boolean> {
  const { data: path, error } = await supabase.rpc("open_worker_document", { p_document_id: documentId, p_action: "delete" });
  if (error || typeof path !== "string") return false;
  const { error: fileError } = await supabase.storage.from(DOCUMENT_BUCKET).remove([path]);
  if (fileError) return false;
  const { error: rowError } = await supabase.rpc("delete_worker_document", { p_document_id: documentId });
  return !rowError;
}
