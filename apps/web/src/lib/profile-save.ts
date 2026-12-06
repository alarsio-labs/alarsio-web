import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Saves the signed-in person's own profile. RLS lets a user change only their own row. A person
 * with no profile row yet (it is normally made at sign-in) gets one. True when it was saved.
 */
export async function saveProfile(
  supabase: SupabaseClient,
  userId: string,
  values: { full_name: string; phone?: string | null }
): Promise<boolean> {
  const { data, error } = await supabase.from("profiles").update(values).eq("id", userId).select("id");
  if (error) return false;
  if (data && data.length > 0) return true;
  const { error: insertError } = await supabase.from("profiles").insert({ id: userId, ...values });
  return !insertError;
}
