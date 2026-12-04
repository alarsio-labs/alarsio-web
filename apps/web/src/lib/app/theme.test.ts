import { describe, expect, it } from "vitest";
import { THEME_SCRIPT, isDark, parseTheme } from "./theme";

describe("parseTheme", () => {
  it("keeps a known choice", () => {
    expect(parseTheme("dark")).toBe("dark");
    expect(parseTheme("light")).toBe("light");
  });
  it("falls back to system for anything else", () => {
    expect(parseTheme(null)).toBe("system");
    expect(parseTheme("blue")).toBe("system");
  });
});

describe("isDark", () => {
  it("follows the system only when the choice is system", () => {
    expect(isDark("system", true)).toBe(true);
    expect(isDark("system", false)).toBe(false);
    expect(isDark("light", true)).toBe(false);
    expect(isDark("dark", false)).toBe(true);
  });
});

describe("THEME_SCRIPT", () => {
  // Runs the script against a fake page for each stored choice and each system setting.
  const run = (stored: string | null, systemDark: boolean) => {
    let theme: string | null = null;
    const parentElement = { setAttribute: (_: string, v: string) => (theme = v) };
    new Function("localStorage", "matchMedia", "document", THEME_SCRIPT)(
      { getItem: () => stored },
      () => ({ matches: systemDark }),
      { currentScript: { parentElement } }
    );
    return theme;
  };

  it("agrees with isDark for every choice", () => {
    for (const stored of [null, "system", "light", "dark"]) {
      for (const systemDark of [true, false]) {
        expect(run(stored, systemDark) === "dark").toBe(isDark(parseTheme(stored), systemDark));
      }
    }
  });
});
