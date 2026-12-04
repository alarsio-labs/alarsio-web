// The signed-in app's appearance: System, Light or Dark (docs/DESIGN.md section 5). The choice is
// kept in this browser's local storage only, never in the database.
export const THEME_KEY = "alarsio-theme";
export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

export const parseTheme = (value: string | null | undefined): Theme => THEMES.find((t) => t === value) ?? "system";

export const isDark = (theme: Theme, systemPrefersDark: boolean): boolean => theme === "dark" || (theme === "system" && systemPrefersDark);

// Runs before the first paint, so a dark choice never flashes light. It sets data-theme on its
// parent, the .app element, and must stay in step with isDark above.
export const THEME_SCRIPT =
  `try{var c=localStorage.getItem("${THEME_KEY}")}catch(e){}` +
  `if(c==="dark"||(c!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches))` +
  `document.currentScript.parentElement.setAttribute("data-theme","dark")`;
