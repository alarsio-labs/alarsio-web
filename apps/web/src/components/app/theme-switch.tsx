"use client";

import { useSyncExternalStore } from "react";
import { THEMES, THEME_KEY, isDark, parseTheme, type Theme } from "@/lib/app/theme";
import { useT } from "./lang-provider";

const listeners = new Set<() => void>();
const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => void listeners.delete(notify);
};
const read = (): Theme => {
  try {
    return parseTheme(localStorage.getItem(THEME_KEY));
  } catch {
    return "system";
  }
};

function choose(theme: Theme) {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Storage is blocked: the choice still applies until the page is closed.
  }
  const app = document.querySelector(".app");
  if (isDark(theme, matchMedia("(prefers-color-scheme: dark)").matches)) app?.setAttribute("data-theme", "dark");
  else app?.removeAttribute("data-theme");
  listeners.forEach((notify) => notify());
}

/** Appearance in the account menu: System, Light or Dark. Saved in this browser only. */
export function ThemeSwitch() {
  const t = useT();
  const theme = useSyncExternalStore(subscribe, read, () => "system" as Theme);
  return (
    <fieldset className="cx-theme">
      <legend className="cx-account-label">{t("theme.title")}</legend>
      <div className="cx-theme-row">
        {THEMES.map((option) => (
          <label key={option}>
            <input type="radio" name="cx-theme" value={option} checked={theme === option} onChange={() => choose(option)} />
            {t(`theme.${option}`)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
