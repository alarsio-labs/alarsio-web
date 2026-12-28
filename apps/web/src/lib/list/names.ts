import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Names for the "Entered by" column, from Identity's member_names_for_ids (ADR-093). One call
 * for the whole list. A failure gives no names, so the list still loads.
 */
export async function readNames(supabase: SupabaseClient, orgId: string, ids: readonly (string | null)[]): Promise<Map<string, string>> {
  const asked = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (asked.length === 0) return new Map();
  const { data } = await supabase.rpc("member_names_for_ids", { p_org_id: orgId, p_user_ids: asked });
  const names = new Map<string, string>();
  for (const row of Array.isArray(data) ? data : []) {
    const { user_id, full_name } = row as { user_id?: unknown; full_name?: unknown };
    if (typeof user_id === "string" && typeof full_name === "string") names.set(user_id, full_name);
  }
  return names;
}
