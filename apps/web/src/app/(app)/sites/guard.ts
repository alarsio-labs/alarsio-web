import { redirect } from "next/navigation";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { isOn } from "@/lib/flags";
import { UUID } from "@/lib/uuid";

// What every sites page does first: the organisation in the URL is a UUID, the
// viewer is signed in, and Identity's can_manage_sites says they are an owner or
// project manager of it. That is presentation: RLS and archive_site() repeat the
// check and are the boundary. The pages read no Identity table (ADR-034 W8).
export async function requireSiteManager(org: unknown, nextFor: (org: string) => string) {
  if (typeof org !== "string" || !UUID.test(org)) redirect("/dashboard");

  const supabase = await supabaseServer();
  const {
    data: { user }
  } = await getAuthUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(nextFor(org))}`);

  const { data: canManage, error } = await supabase.rpc("can_manage_sites", { p_org_id: org });
  // A failed check is not "not a manager": say so, rather than hide it.
  if (error) redirect("/dashboard?error=generic");
  if (canManage !== true) redirect("/dashboard");

  return { supabase, org };
}

// Whether to draw the owner's approval screens: FLAG_SITE_APPROVAL is on and the viewer is an
// owner. Presentation only; review_site() checks the caller itself (ADR-062).
export async function showSiteReview(supabase: Awaited<ReturnType<typeof requireSiteManager>>["supabase"], org: string) {
  if (!isOn("SITE_APPROVAL")) return false;
  const { data } = await supabase.rpc("is_org_owner", { p_org_id: org });
  return data === true;
}
