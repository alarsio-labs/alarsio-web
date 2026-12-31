"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import type { FrameNav } from "@/lib/app/nav";
import { searchShortcut } from "@/lib/app/search-shortcut";
import type { NameState } from "@/app/(app)/account-actions";
import { AccountDetails } from "./account-details";
import { LanguageSwitch } from "./language-switch";
import { useT } from "./lang-provider";
import { NameForm } from "./name-form";
import { Icon } from "./nav-icon";
import { MenuSheet } from "./menu-sheet";
import { MenuGroups, PageStrip, SectionTabs, SiteSwitch } from "./sidebar-nav";
import { ThemeSwitch } from "./theme-switch";

// The console's top bar (docs/DESIGN.md section 5): the wordmark on a slate bar, the picked
// site with the way back to Company, the organisation switcher and an account menu. Beside
// the page: the sidebar. On a phone the sidebar becomes a sheet behind the Menu button, with a
// strip of pages under the bar and the section tabs at the bottom. The caller passes the
// sign-out server action, so these stay plain components. The account menu is a native
// <details>, so it opens without JavaScript; a small client wrapper adds Escape and outside click.

type SignOut = (form: FormData) => void | Promise<void>;
type UpdateName = (prev: NameState, form: FormData) => Promise<NameState>;

const initial = (s: string) => s.trim().charAt(0).toUpperCase() || "A";

/** The wordmark: back to /dashboard, which sends a one-organisation user to their home. */
export function Brand() {
  const t = useT();
  return (
    <Link href="/dashboard" className="cx-brand" aria-label={t("menu.brand")}>
      <span className="cx-brand-mark" aria-hidden="true" />
      <span className="cx-brand-name">Alarsio</span>
    </Link>
  );
}

/** The organisation and role; opens the dashboard hub to change organisation. */
export function OrgSwitch({ orgName, roleLabel }: { orgName: string; roleLabel?: string }) {
  const t = useT();
  return (
    <Link href="/dashboard" className="cx-org" title={t("nav.changeOrg")}>
      <span className="cx-org-avatar" aria-hidden="true">{initial(orgName)}</span>
      <span className="cx-org-text">
        <span className="cx-org-name">{orgName}</span>
        {roleLabel && <span className="cx-org-role">{roleLabel}</span>}
      </span>
      <Icon name="chevrons" size={16} />
    </Link>
  );
}

export function SignOutButton({ signOut }: { signOut: SignOut }) {
  const t = useT();
  return (
    <form action={signOut} className="cx-signout">
      <button type="submit" className="cx-signout-btn">
        <Icon name="signout" size={16} />
        {t("menu.signOut")}
      </button>
    </form>
  );
}

/** The round account button and its menu: who is signed in, their name, and Sign out. */
export function AccountMenu({
  email,
  name,
  updateName,
  signOut,
  org
}: {
  email?: string;
  name?: string | null;
  updateName?: UpdateName;
  signOut: SignOut;
  /** The organisation switcher; shown here on a phone, where the bar has no room for it. */
  org?: ReactNode;
}) {
  const t = useT();
  const label = name || email;
  return (
    <AccountDetails>
      <summary className="cx-account-button" aria-label={t("menu.account")}>
        {label ? initial(label) : <Icon name="workers" size={18} />}
      </summary>
      <div className="cx-pop cx-account-panel">
        {org && <div className="cx-org-narrow">{org}</div>}
        {email && (
          <p className="cx-account-email">
            <span className="cx-account-label">{t("menu.signedInAs")}</span>
            {name && <span className="cx-account-name">{name}</span>}
            <span title={email}>{email}</span>
          </p>
        )}
        {updateName && <NameForm name={name ?? null} action={updateName} />}
        <Link href="/account" className="cx-signout-btn">
          <Icon name="workers" size={16} />
          {t("menu.myAccount")}
        </Link>
        <ThemeSwitch />
        <LanguageSwitch />
        <SignOutButton signOut={signOut} />
      </div>
    </AccountDetails>
  );
}

export function AppTopBar({
  orgName,
  roleLabel,
  email,
  name,
  updateName,
  nav = null,
  signOut
}: {
  orgName?: string;
  roleLabel?: string;
  email?: string;
  name?: string | null;
  updateName?: UpdateName;
  /** The menus of the open organisation; null on a page with none (the dashboard hub). */
  nav?: FrameNav | null;
  signOut: SignOut;
}) {
  const t = useT();
  const org = orgName ? <OrgSwitch orgName={orgName} roleLabel={roleLabel} /> : null;
  const search = nav?.tabs.find((l) => l.id === "search");
  const menus = nav && (
    <>
      <SiteSwitch site={nav.site} choices={nav.choices} page={nav.current?.path ?? ""} />
      <MenuGroups groups={nav.groups} current={nav.current} />
    </>
  );
  return (
    <>
      <header className="cx-top">
        <div className="cx-bar">
          {menus && <MenuSheet>{menus}</MenuSheet>}
          <Brand />
          {nav?.site && (
            <div className="cx-where">
              <Link href={nav.home} className="cx-back" aria-label={t("nav.backToCompany")}>
                <Icon name="back" />
                <span>{t("nav.backToCompany")}</span>
              </Link>
              <span className="cx-where-site">{nav.site.name}</span>
            </div>
          )}
          <div className="cx-top-end">
            {search && (
              <Link ref={searchShortcut} href={search.path} className="cx-search" aria-label={search.label} title={search.label} aria-keyshortcuts="Control+K Meta+K">
                <Icon name="search" />
                <kbd className="cx-kbd" aria-hidden="true">Ctrl K</kbd>
              </Link>
            )}
            <div className="cx-org-wide">{org}</div>
            <AccountMenu email={email} name={name} updateName={updateName} signOut={signOut} org={org} />
          </div>
        </div>
        {nav && (
          <PageStrip
            links={nav.strip}
            current={nav.current}
            label={nav.site || !nav.section ? t("nav.thisSite") : t("nav.pages", { section: t(`section.${nav.section}`) })}
          />
        )}
      </header>
      {menus && <div className="cx-side">{menus}</div>}
      {nav && <SectionTabs links={nav.tabs} section={nav.section} />}
    </>
  );
}

/** Where you are, above the page title: organisation / site / page. */
export function Crumbs({ orgName, siteName, pageLabel }: { orgName: string; siteName?: string; pageLabel?: string }) {
  const t = useT();
  return (
    <nav className="cx-crumbs" aria-label={t("nav.breadcrumb")}>
      <ol>
        <li>
          <Icon name="folder" size={15} />
          <Link href="/dashboard" className="cx-crumb">{orgName}</Link>
        </li>
        {siteName && (
          <li>
            <span className="cx-crumb-sep" aria-hidden="true">/</span>
            <span className="cx-crumb">{siteName}</span>
          </li>
        )}
        {pageLabel && (
          <li>
            <span className="cx-crumb-sep" aria-hidden="true">/</span>
            <span className="cx-crumb cx-crumb-here" aria-current="page">{pageLabel}</span>
          </li>
        )}
      </ol>
    </nav>
  );
}
