import { en } from "./en";
import { hi } from "./hi";

// English and Hindi for the signed-in dashboard. The choice is a cookie (lib/i18n/server.ts) because
// pages render on the server; it is never stored in the database. Same values as the phone: "en" | "hi".
export const LANGS = ["en", "hi"] as const;
export type Lang = (typeof LANGS)[number];
export type Key = keyof typeof en;
export type Vars = Record<string, string | number>;

export const LANG_COOKIE = "alarsio-lang";

export const parseLang = (value: string | null | undefined): Lang | null => LANGS.find((l) => l === value) ?? null;

/** Hindi when the browser's first language is Hindi, else English (the phone's rule for its device language). */
export const langFromHeader = (acceptLanguage: string | null | undefined): Lang =>
  acceptLanguage?.trim().toLowerCase().startsWith("hi") ? "hi" : "en";

const DICT: Record<Lang, Record<Key, string>> = { en, hi };

/** The text for a key, with `{name}` placeholders filled from `vars`. */
export function t(lang: Lang, key: Key, vars?: Vars): string {
  const text = DICT[lang][key];
  return vars ? text.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match)) : text;
}

type PluralBase = { [K in Key]: K extends `${infer B}.one` ? B : never }[Key];

/** A counted phrase: `<base>.one` for 1, `<base>.other` for the rest. `{n}` is the count. */
export const tn = (lang: Lang, base: PluralBase, n: number, vars?: Vars): string =>
  t(lang, `${base}.${n === 1 ? "one" : "other"}` as Key, { n, ...vars });

/** A site's status word (planned, active, ...) in `lang`; an unknown one is shown as it is. */
export const siteStatusLabel = (lang: Lang, status: string): string => {
  const key = `siteStatus.${status}`;
  return key in en ? t(lang, key as Key) : status;
};

/**
 * A status chip word. English keeps the caller's own wording; Hindi looks the word up and
 * keeps the English word when it has no translation yet.
 */
export function statusLabel(lang: Lang, word: string): string {
  const key = `status.${word.trim().toLowerCase()}`;
  return lang === "hi" && key in hi ? t(lang, key as Key) : word;
}
