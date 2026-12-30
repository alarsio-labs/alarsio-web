import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/workers/form";
import { DOCUMENT_BUCKET } from "@/lib/workers/documents";

// POST, so nothing prefetches it: each call records a view (ADR-095 E4). The bytes pass
// through here because the bucket hands out no links.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string; documentId: string }> }) {
  const { id, documentId } = await params;
  const org = request.nextUrl.searchParams.get("org") ?? "";
  if (![id, documentId, org].every((v) => UUID.test(v))) return new NextResponse(null, { status: 404 });

  const supabase = await supabaseServer();
  const { data: path, error } = await supabase.rpc("open_worker_document", { p_document_id: documentId });
  const file = !error && typeof path === "string" ? (await supabase.storage.from(DOCUMENT_BUCKET).download(path)).data : null;
  if (!file) {
    return NextResponse.redirect(new URL(`/workers/${id}?org=${org}&tab=documents&error=doc_failed`, request.url), 303);
  }
  return new NextResponse(file, {
    headers: { "Content-Type": file.type, "Content-Disposition": "inline", "Cache-Control": "private, no-store" }
  });
}
