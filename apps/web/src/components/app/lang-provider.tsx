"use client";

import { createContext, useContext, type ReactNode } from "react";
import { statusLabel, t, type Key, type Lang, type Vars } from "@/lib/i18n";

// The language of the request, handed down by the (app) layout so client components read it
// without each one taking a prop. Server Components use getT() from lib/i18n/server.ts instead.
const LangContext = createContext<Lang>("en");

export function LangProvider({ lang, children }: { lang: Lang; children: ReactNode }) {
  return <LangContext.Provider value={lang}>{children}</LangContext.Provider>;
}

export const useLang = (): Lang => useContext(LangContext);

export function useT(): (key: Key, vars?: Vars) => string {
  const lang = useLang();
  return (key, vars) => t(lang, key, vars);
}

/** The hidden "Loading…" a skeleton reads aloud. A client piece, so a loading screen stays static. */
export function LoadingLabel() {
  const t = useT();
  return <span className="sr-only">{t("loading")}</span>;
}

/** A status chip word in the current language. */
export function useStatusLabel(): (word: string) => string {
  const lang = useLang();
  return (word) => statusLabel(lang, word);
}
