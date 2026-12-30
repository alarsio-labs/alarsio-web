// Where the public header, the full-screen menu and the site footer point (docs/DESIGN.md
// v2.1, "Public frame"). One list, so a link added here shows everywhere it belongs.

import { ROLES, roleId } from "@/lib/landing/content";

export type NavLink = { href: string; label: string };
/** A header entry that opens a short list of links instead of going to one page. */
export type NavGroup = { label: string; links: NavLink[] };

export function isNavGroup(item: NavLink | NavGroup): item is NavGroup {
  return "links" in item;
}

/**
 * "Who we serve": the four roles, each linking to its card in the home page's "Four roles" section.
 * Built from the same cards, so a role added or renamed there shows up here with its own anchor.
 */
export const WHO_WE_SERVE: NavLink[] = ROLES.cards.map((c) => ({ href: `/#${roleId(c.role)}`, label: `${c.role}s` }));

/** The header's entries on wide screens, in order. */
export const HEADER_ITEMS: (NavLink | NavGroup)[] = [
  { href: "/#features", label: "Features" },
  { href: "/#how", label: "How it works" },
  { label: "Who we serve", links: WHO_WE_SERVE },
  { href: "/pricing", label: "Pricing" },
  { href: "/download", label: "Download app" },
  { href: "/about", label: "About" },
  { href: "/contact", label: "Contact" }
];

/** The Hindi pages' header and menu: only the pages that exist in Hindi (lib/site/locale.ts). */
export const HI_HEADER_ITEMS: NavLink[] = [
  { href: "/hi#features", label: "फ़ीचर" },
  { href: "/hi#how", label: "कैसे काम करता है" },
  { href: "/hi/pricing", label: "क़ीमत" },
  { href: "/hi/download", label: "ऐप डाउनलोड" },
  { href: "/hi/contact", label: "संपर्क" }
];

export const HI_MENU_LINKS: NavLink[] = [...HI_HEADER_ITEMS, { href: "/demo", label: "मुफ़्त डेमो बुक करें" }];

/**
 * The small links under the sign-in and other account pages, which have no site header or
 * footer: a visitor who lands there can still find the app and a way to reach us.
 */
export const AUTH_FOOTER_LINKS: NavLink[] = [
  { href: "/download", label: "Download app" },
  { href: "/contact", label: "Contact" }
];

/** The full-screen menu: every public destination, numbered in the order shown. */
export const MENU_LINKS: NavLink[] = [
  { href: "/#features", label: "Features" },
  { href: "/#how", label: "How it works" },
  { href: "/#roles", label: "Who does what" },
  { href: "/pricing", label: "Pricing" },
  { href: "/download", label: "Download app" },
  { href: "/#faq", label: "Questions" },
  { href: "/about", label: "About" },
  { href: "/demo", label: "Book a free demo" },
  { href: "/contact", label: "Contact" }
];

export const FOOTER_COLUMNS: { title: string; links: NavLink[] }[] = [
  {
    title: "Product",
    links: [
      { href: "/#features", label: "Features" },
      { href: "/#how", label: "How it works" },
      { href: "/#roles", label: "Who does what" },
      { href: "/pricing", label: "Pricing" },
      { href: "/resources", label: "Guides" },
      { href: "/#faq", label: "Questions" }
    ]
  },
  {
    title: "Get started",
    links: [
      { href: "/demo", label: "Book a free demo" },
      { href: "/download", label: "Download app" },
      { href: "/sign-in", label: "Sign in" }
    ]
  },
  {
    title: "Company",
    links: [
      { href: "/about", label: "About" },
      { href: "/contact", label: "Contact" }
    ]
  },
  {
    title: "Legal",
    links: [
      { href: "/privacy", label: "Privacy Policy" },
      { href: "/terms", label: "Terms of Service" },
      { href: "/delete-account", label: "Delete account" }
    ]
  }
];
