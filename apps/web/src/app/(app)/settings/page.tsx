import { redirect } from "next/navigation";
import { Button } from "@/components/app/button";
import { Card } from "@/components/app/card";
import { Notice } from "@/components/app/notice";
import { PageHead } from "@/components/app/page-head";
import { StatusTag } from "@/components/app/status-tag";
import { getT } from "@/lib/i18n/server";
import { messageFor } from "@/lib/messages";
import { ADD_ONS, modulesOn } from "@/lib/modules";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";
import { Field, inputClass } from "@/components/form";
import { DEFAULT_HEADS, headText } from "@/lib/cash/expense";
import { getLang } from "@/lib/i18n/server";
import { addExpenseHead, setModuleEnabled } from "./actions";

export async function generateMetadata() {
  return { title: (await getT())("link.settings") };
}

export default async function SettingsPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const org = params.org;
  if (typeof org !== "string" || !UUID.test(org)) redirect("/dashboard");
  const actionError = messageFor(params.error);

  const supabase = await supabaseServer();
  const {
    data: { user }
  } = await getAuthUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(`/settings?org=${org}`)}`);

  const [t, { data: orgRow }, { data: isOwner }, switches] = await Promise.all([
    getT(),
    supabase.from("organizations").select("name").eq("id", org).maybeSingle(),
    supabase.rpc("is_org_owner", { p_org_id: org }),
    supabase.from("org_modules").select("module, enabled").eq("org_id", org)
  ]);
  if (!orgRow || isOwner !== true) redirect("/dashboard");
  const on = modulesOn(switches.data ?? []);
  const lang = await getLang();
  const heads = on.has("other_expenses") ? await supabase.from("expense_heads").select("name").eq("org_id", org).order("name") : null;

  return (
    <main className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:py-10">
      <PageHead eyebrow={orgRow.name} title={t("link.settings")} />
      {actionError && <Notice kind="error">{actionError}</Notice>}
      {params.saved === "1" && !actionError && <Notice kind="info">{t("form.saved")}</Notice>}
      <Card title={t("set.modules")} id="set-modules">
        {switches.error ? (
          <Notice kind="error">{t("set.loadFailed")}</Notice>
        ) : (
          <ul className="grid gap-4">
            {ADD_ONS.map((m) => {
              const name = t(`module.${m}`);
              const enabled = on.has(m);
              return (
                <li key={m} className="flex flex-wrap items-center justify-between gap-3">
                  <span className="ov-tags items-center">
                    {name}
                    <StatusTag tone={enabled ? "ink" : "muted"}>{enabled ? "On" : "Off"}</StatusTag>
                  </span>
                  <form action={setModuleEnabled}>
                    <input type="hidden" name="org_id" value={org} />
                    <input type="hidden" name="module" value={m} />
                    <input type="hidden" name="enabled" value={enabled ? "false" : "true"} />
                    <Button type="submit" variant="secondary" aria-label={t(enabled ? "set.offFor" : "set.onFor", { name })}>
                      {t(enabled ? "set.off" : "set.on")}
                    </Button>
                  </form>
                </li>
              );
            })}
          </ul>
        )}
        <p className="ax-empty">{t("set.kept")}</p>
      </Card>
      {heads && (
        <Card title={t("expense.heads")} id="set-heads">
          {heads.error && <Notice kind="error">{t("set.loadFailed")}</Notice>}
          <p className="ov-tags">
            {[...DEFAULT_HEADS, ...(heads.data ?? []).map((h) => h.name as string)].map((h) => (
              <StatusTag key={h} tone="ink">{headText(lang, h)}</StatusTag>
            ))}
          </p>
          <form action={addExpenseHead} className="mt-3 flex flex-wrap items-end gap-3">
            <input type="hidden" name="org_id" value={org} />
            <Field label={t("expense.newHead")}>
              <input name="name" required maxLength={40} className={inputClass} />
            </Field>
            <Button type="submit" variant="secondary">{t("expense.addHead")}</Button>
          </form>
        </Card>
      )}
    </main>
  );
}
