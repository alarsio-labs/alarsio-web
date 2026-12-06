"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { checkNewPassword } from "@/lib/auth/password";
import { ACCOUNT_MESSAGE, deleteRefusal, type AccountState } from "@/lib/profile-account";
import { NAME_MESSAGE, parseDisplayName } from "@/lib/profile-name";
import { PHONE_MESSAGE, parsePhone } from "@/lib/profile-phone";
import { saveProfile } from "@/lib/profile-save";
import { messageFor } from "@/lib/messages";

type Prev = AccountState;

const fail = (message: string): AccountState => ({ status: "error", message });
const text = (form: FormData, key: string) => {
  const v = form.get(key);
  return typeof v === "string" ? v : "";
};

// The signed-in person and a client that runs as them. RLS stays the boundary.
async function signedIn() {
  const supabase = await supabaseServer();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  return { supabase, user, email: user?.email };
}

export async function updateMyProfile(_prev: Prev, form: FormData): Promise<AccountState> {
  const name = parseDisplayName(form.get("full_name"));
  if (!name.ok) return fail(NAME_MESSAGE[name.code]);
  const phone = parsePhone(form.get("phone"));
  if (!phone.ok) return fail(PHONE_MESSAGE);

  const { supabase, user } = await signedIn();
  if (!user) return fail(ACCOUNT_MESSAGE.signed_out);
  if (!(await saveProfile(supabase, user.id, { full_name: name.name, phone: phone.phone }))) return fail(ACCOUNT_MESSAGE.profile_failed);
  revalidatePath("/", "layout");
  return { status: "saved" };
}

export async function changeMyPassword(_prev: Prev, form: FormData): Promise<AccountState> {
  const next = text(form, "new_password");
  const problem = checkNewPassword(next, text(form, "confirm_password"));
  if (problem) return fail(messageFor(problem) ?? ACCOUNT_MESSAGE.password_failed);

  const { supabase, email } = await signedIn();
  if (!email) return fail(ACCOUNT_MESSAGE.signed_out);
  const { error: wrong } = await supabase.auth.signInWithPassword({ email, password: text(form, "current_password") });
  if (wrong) return fail(ACCOUNT_MESSAGE.wrong_password);
  const { error } = await supabase.auth.updateUser({ password: next });
  if (error) return fail(ACCOUNT_MESSAGE.password_failed);
  // A changed password should end every other session, such as a lost phone.
  const { error: others } = await supabase.auth.signOut({ scope: "others" });
  return others ? fail(ACCOUNT_MESSAGE.other_sessions) : { status: "saved" };
}

// Same order as the phone (ADR-066): a fresh password check, eligibility, remove the
// picture through Storage, then delete. Deletion needs a password sign-in in the last 5 minutes.
export async function deleteMyAccount(_prev: Prev, form: FormData): Promise<AccountState> {
  if (form.get("confirm") !== "on") return fail(ACCOUNT_MESSAGE.delete_failed);
  const { supabase, user, email } = await signedIn();
  if (!user || !email) return fail(ACCOUNT_MESSAGE.signed_out);
  const { error: wrong } = await supabase.auth.signInWithPassword({ email, password: text(form, "password") });
  if (wrong) return fail(ACCOUNT_MESSAGE.wrong_password);

  const preflight = await supabase.rpc("prepare_my_account_deletion");
  if (preflight.error) return fail(deleteRefusal(preflight.error.code));
  const { error: removeError } = await supabase.storage.from("avatars").remove([`${user.id}/avatar.jpg`]);
  if (removeError) return fail(ACCOUNT_MESSAGE.delete_failed);
  const { error } = await supabase.rpc("delete_my_account");
  if (error) return fail(deleteRefusal(error.code));

  await supabase.auth.signOut({ scope: "local" });
  redirect("/sign-in");
}
