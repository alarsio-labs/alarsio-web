"use server";

import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { NAME_MESSAGE, parseDisplayName } from "@/lib/profile-name";
import { saveProfile } from "@/lib/profile-save";

export type NameState = { status: "idle" } | { status: "saved"; name: string } | { status: "error"; message: string };

// Saves the signed-in person's own display name (pre-launch audit issue 6: anyone created
// without a name stayed "New user"). RLS is the boundary: profiles_update lets a user change
// only their own row, and only full_name is granted (identity_org_membership migration).
export async function updateMyName(_prev: NameState, form: FormData): Promise<NameState> {
  const parsed = parseDisplayName(form.get("full_name"));
  if (!parsed.ok) return { status: "error", message: NAME_MESSAGE[parsed.code] };

  const supabase = await supabaseServer();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) return { status: "error", message: NAME_MESSAGE.name_failed };

  if (!(await saveProfile(supabase, user.id, { full_name: parsed.name }))) return { status: "error", message: NAME_MESSAGE.name_failed };
  revalidatePath("/", "layout");
  return { status: "saved", name: parsed.name };
}
