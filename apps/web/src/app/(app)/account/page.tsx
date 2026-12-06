import { redirect } from "next/navigation";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { Card } from "@/components/app/card";
import { PageHead } from "@/components/app/page-head";
import { changeMyPassword, deleteMyAccount, updateMyProfile } from "./actions";
import { DeleteForm, PasswordForm, ProfileForm } from "./account-forms";

export const metadata = { title: "My account" };

export default async function AccountPage() {
  const {
    data: { user }
  } = await getAuthUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent("/account")}`);

  const supabase = await supabaseServer();
  const { data: profile } = await supabase.from("profiles").select("full_name, phone").eq("id", user.id).maybeSingle();
  const name = typeof profile?.full_name === "string" ? profile.full_name : "";
  const phone = typeof profile?.phone === "string" ? profile.phone : "";

  return (
    <main className="mx-auto grid max-w-3xl gap-6 px-4 py-8 sm:py-10">
      <PageHead eyebrow={user.email ?? "Signed in"} title="My account" />
      <Card title="Your details" id="ac-profile">
        <ProfileForm name={name} phone={phone} action={updateMyProfile} />
      </Card>
      <Card title="Change password" id="ac-password">
        <PasswordForm action={changeMyPassword} />
      </Card>
      <Card title="Delete my account" id="ac-delete">
        <p className="ax-empty mb-3">
          You cannot delete the account while you are the only owner of an organisation. Make another person an owner first.
        </p>
        <DeleteForm action={deleteMyAccount} />
      </Card>
    </main>
  );
}
