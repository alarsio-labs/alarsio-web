import type { supabaseServer } from "@/lib/supabase/server";
import { PHOTO_URL_SECONDS } from "@/lib/cash/list";

/** A signed link for each request photo, keyed by its storage path. Storage RLS decides which are given. */
export async function requestPhotoUrls(supabase: Awaited<ReturnType<typeof supabaseServer>>, paths: (string | null)[]): Promise<Map<string, string>> {
  const wanted = paths.filter((p): p is string => p !== null);
  if (wanted.length === 0) return new Map();
  const { data } = await supabase.storage.from("material-request-photos").createSignedUrls(wanted, PHOTO_URL_SECONDS);
  return new Map((data ?? []).flatMap((d) => (d.path && d.signedUrl ? [[d.path, d.signedUrl] as const] : [])));
}
