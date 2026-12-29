import { Suspense, type ReactNode } from "react";
import { headers } from "next/headers";
import { AddToHomeScreenHint } from "@/components/app/add-to-home-screen-hint";
import { AppFrame } from "@/components/app/app-frame";
import { AppTopBar } from "@/components/app/app-top-bar";
import { LangProvider } from "@/components/app/lang-provider";
import { THEME_SCRIPT } from "@/lib/app/theme";
import { getLang } from "@/lib/i18n/server";
import { toMemberships } from "@/lib/dashboard/memberships";
import { getAuthUser, getMembershipRows, supabaseServer } from "@/lib/supabase/server";
import { readMenuSites } from "@/lib/sites/menu";
import { shownName } from "@/lib/profile-name";
import { updateMyName } from "./account-actions";
import { signOut } from "../(auth)/actions";
import { anton, devanagari, mono } from "../fonts";
import "../landing.css";
import "../v2-form.css";
import "./console.css";

// The frame of every signed-in page (docs/DESIGN.md section 4, the app console): a
// top bar and a sidebar with the Company or the Site menu. The memberships are read
// once per request (getMembershipRows, shared with the dashboard), as the signed-in user; each page still checks the user and its role
// itself, so this layout only draws.
export default async function AppLayout({ children }: { children: ReactNode }) {
  const nonce = (await headers()).get("x-csp-nonce") ?? undefined;
  const lang = await getLang();
  const {
    data: { user }
  } = await getAuthUser();
  // The memberships, the person's own name (audit issue 6) and the sites for the switcher, read side by side.
  const supabase = await supabaseServer();
  const [rows, profile, sites, addOns] = await Promise.all([
    getMembershipRows(),
    user ? supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle() : Promise.resolve(null),
    user ? readMenuSites(supabase) : [],
    user ? supabase.from("org_modules").select("org_id, module").in("module", ["material_requests", "store"]).eq("enabled", true) : null
  ]);
  const memberships = toMemberships(rows);
  const orgsWith = (module: string) => (addOns?.data ?? []).filter((r) => r.module === module).map((r) => r.org_id);
  const fullName: unknown = profile?.data?.full_name;
  const name = shownName(typeof fullName === "string" ? fullName : null);

  return (
    // The script sets data-theme from the saved choice before first paint; React never owns that attribute.
    <div lang={lang} className={`lp app ${anton.variable} ${mono.variable} ${devanagari.variable}`} suppressHydrationWarning>
      <script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      <LangProvider lang={lang}>
        <Suspense fallback={<AppTopBar email={user?.email} name={name} signOut={signOut} />}>
          <AppFrame memberships={memberships} sites={sites} requestOrgs={orgsWith("material_requests")} storeOrgs={orgsWith("store")} email={user?.email} name={name} updateName={updateMyName} signOut={signOut} />
        </Suspense>
        {/* Each page draws its own <main>; this wrapper is the skip link's target. */}
        <div id="main" tabIndex={-1} className="app-body">
          {user ? <AddToHomeScreenHint /> : null}
          {children}
        </div>
      </LangProvider>
    </div>
  );
}
