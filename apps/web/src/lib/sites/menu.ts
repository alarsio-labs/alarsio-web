import type { SupabaseClient } from "@supabase/supabase-js";
import { UUID } from "../uuid";

// The sites the sidebar's switcher offers. RLS already cuts the rows to the sites the user can see,
// across all their organisations; the frame picks the organisation from the URL.

export type MenuSite = { id: string; orgId: string; name: string; archived: boolean; approved: boolean };

const LIMIT = 500;

/** A malformed row is skipped. */
export function toMenuSites(rows: unknown): MenuSite[] {
  if (!Array.isArray(rows)) return [];
  return (rows as Array<Record<string, unknown> | null>).flatMap((r) =>
    r && typeof r.id === "string" && UUID.test(r.id) && typeof r.org_id === "string" && typeof r.name === "string"
      ? [{ id: r.id, orgId: r.org_id, name: r.name, archived: r.status === "archived", approved: r.approval_status === "approved" }]
      : []
  );
}

/** Empty when the read fails: the Company menu still works without it. */
export async function readMenuSites(supabase: SupabaseClient): Promise<MenuSite[]> {
  const { data } = await supabase.from("sites").select("id, org_id, name, status, approval_status").order("name").limit(LIMIT);
  return toMenuSites(data);
}
