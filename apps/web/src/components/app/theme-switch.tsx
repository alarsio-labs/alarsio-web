"use client";

import { useSyncExternalStore } from "react";
import { THEMES, THEME_KEY, isDark, parseTheme, type Theme } from "@/lib/app/theme";

const LABEL: Record<Theme, string> = { system: "System", light: "Light", dark: "Dark" };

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
  const theme = useSyncExternalStore(subscribe, read, () => "system" as Theme);
  return (
    <fieldset className="cx-theme">
      <legend className="cx-account-label">Appearance</legend>
      <div className="cx-theme-row">
        {THEMES.map((t) => (
          <label key={t}>
            <input type="radio" name="cx-theme" value={t} checked={theme === t} onChange={() => choose(t)} />
            {LABEL[t]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
