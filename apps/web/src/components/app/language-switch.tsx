"use client";

import { useId, useTransition } from "react";
import { setLanguage } from "@/app/(app)/language-actions";
import { LANGS, type Lang } from "@/lib/i18n";
import { useLang, useT } from "./lang-provider";

// Each language is written in itself, so a person who cannot read the current one still finds theirs.
const NAME: Record<Lang, string> = { en: "English", hi: "हिन्दी" };

/** English or Hindi, in the account menu and on the account page. Saved in this browser's cookie. */
export function LanguageSwitch({ showTitle = true }: { showTitle?: boolean }) {
  const lang = useLang();
  const t = useT();
  const group = useId();
  const [pending, start] = useTransition();
  return (
    <fieldset className="cx-theme" disabled={pending}>
      <legend className={showTitle ? "cx-account-label" : "sr-only"}>{t("lang.title")}</legend>
      <div className="cx-theme-row" data-count={LANGS.length}>
        {LANGS.map((l) => (
          <label key={l} lang={l}>
            <input type="radio" name={group} value={l} checked={lang === l} onChange={() => start(() => setLanguage(l))} />
            {NAME[l]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
