"use server";

import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { forgetInvite } from "@/lib/auth/pending-invite";

export async function acceptInvite(form: FormData) {
  const token = form.get("token");
  if (typeof token !== "string" || !/^[0-9a-f]{64}$/.test(token)) redirect("/invite/invalid");

  const supabase = await supabaseServer();
  // null for unknown, expired, revoked or used: one answer for all (ADR-019, I5).
  // PT403: the signed-in email is not the one the invite was sent to (ADR-065); the invite stays unused.
  const { data, error } = await supabase.rpc("accept_invite", { p_token: token });
  // Used or refused, the remembered invite is done: the dashboard must not send them back.
  await forgetInvite();
  if (error?.code === "PT429") redirect("/invite/invalid?reason=rate");
  if (error?.code === "PT422") redirect("/invite/invalid?reason=owner");
  if (error?.code === "PT403") redirect("/invite/invalid?reason=email");
  if (error || typeof data !== "string") redirect("/invite/invalid");
  redirect("/dashboard");
}

// "Not you?" on the invite page: sign out, then come back to the same invite to sign in or
// sign up with the address it was sent to. The token is checked before it goes into a URL.
export async function signOutForInvite(form: FormData) {
  const token = form.get("token");
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) redirect("/sign-in?error=sign_out_failed");
  if (typeof token !== "string" || !/^[0-9a-f]{64}$/.test(token)) redirect("/sign-in");
  redirect(`/sign-in?next=${encodeURIComponent(`/invite/${token}`)}`);
}
