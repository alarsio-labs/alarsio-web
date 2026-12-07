import { redirect } from "next/navigation";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { LanguageSwitch } from "@/components/app/language-switch";
import { Card } from "@/components/app/card";
import { PageHead } from "@/components/app/page-head";
import { changeMyPassword, deleteMyAccount, updateMyProfile } from "./actions";
import { DeleteForm, PasswordForm, ProfileForm } from "./account-forms";

export async function generateMetadata() {
  return { title: (await getT())("account.title") };
}

export default async function AccountPage() {
  const {
    data: { user }
  } = await getAuthUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent("/account")}`);
  const t = await getT();

  const supabase = await supabaseServer();
  const { data: profile } = await supabase.from("profiles").select("full_name, phone").eq("id", user.id).maybeSingle();
  const name = typeof profile?.full_name === "string" ? profile.full_name : "";
  const phone = typeof profile?.phone === "string" ? profile.phone : "";

  return (
    <main className="mx-auto grid max-w-3xl gap-6 px-4 py-8 sm:py-10">
      <PageHead eyebrow={user.email ?? t("account.signedIn")} title={t("account.title")} />
      <Card title={t("account.details")} id="ac-profile">
        <ProfileForm name={name} phone={phone} action={updateMyProfile} />
      </Card>
      <Card title={t("lang.title")} id="ac-language">
        <p className="ax-empty mb-3">{t("lang.note")}</p>
        <LanguageSwitch showTitle={false} />
      </Card>
      <Card title={t("account.password")} id="ac-password">
        <PasswordForm action={changeMyPassword} />
      </Card>
      <Card title={t("account.delete")} id="ac-delete">
        <p className="ax-empty mb-3">{t("account.deleteWarn")}</p>
        <DeleteForm action={deleteMyAccount} />
      </Card>
    </main>
  );
}
