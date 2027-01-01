import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const SHEETS = [
  "home.css",
  "landing.css",
  "v2-form.css",
  "(site)/site.css",
  "(site)/about/about.css",
  "(site)/pricing/pricing.css",
  "(auth)/auth.css",
  "(app)/console.css",
];

const SPACING = /(?<![\w-])(?:padding|margin|gap|row-gap|column-gap)[a-z-]*\s*:\s*[^;{}]+/g;

describe("spacing", () => {
  // 1 to 3 px are hairline nudges; anything larger steps in 4s (docs/DESIGN.md).
  it.each(SHEETS)("%s stays on the 4px grid", (sheet) => {
    const css = readFileSync(new URL(sheet, import.meta.url), "utf8");
    const offGrid = (css.match(SPACING) ?? []).filter((declaration) =>
      [...declaration.matchAll(/(?<![\w.])(\d+)px/g)].some(([, px]) => Number(px) > 3 && Number(px) % 4 !== 0),
    );
    expect(offGrid).toEqual([]);
  });
});

// Public pages use five text sizes: label, body, lead, title and one headline (docs/DESIGN.md).
// 0.6em is the marquee's separator, sized from its own line.
const PUBLIC_SIZES: Record<string, string[]> = {
  "home.css": [],
  "landing.css": [],
  "(site)/site.css": [],
  "(site)/about/about.css": [],
  "(site)/pricing/pricing.css": [],
  "(auth)/auth.css": [],
  // Devanagari sets larger than Anton, so the Hindi headline is smaller.
  "(hi)/hi/hi.css": ["clamp(32px, 4.4vw, 56px)"],
};
const SCALE = ["12px", "16px", "20px", "28px", "clamp(40px, 4.4vw, 64px)", "0.6em"];

describe("type scale", () => {
  it.each(Object.entries(PUBLIC_SIZES))("%s uses only the listed sizes", (sheet, extra) => {
    const css = readFileSync(new URL(sheet, import.meta.url), "utf8");
    const sizes = [...css.matchAll(/font-size:\s*([^;}!]+)/g)].map(([, size]) => size!.trim());
    expect(sizes.filter((size) => ![...SCALE, ...extra].includes(size))).toEqual([]);
    expect(css).not.toMatch(/font:(?!\s*inherit)/);
  });
});

// Cream, ink, red and red-deep are written once, in globals.css (docs/DESIGN.md).
describe("brand colours", () => {
  it.each(["landing.css", "(auth)/auth.css"])("%s reads them instead of repeating them", (sheet) => {
    const css = readFileSync(new URL(sheet, import.meta.url), "utf8");
    expect(css).not.toMatch(/#(e7e2d8|171717|ef493c|b92725)\b/i);
  });
});

// Inter has no Devanagari letters, so Hindi text needs the Hindi font in the same stack.
// The wordmark is the one English-only stack.
describe("Hindi fallback", () => {
  it.each(["globals.css", "(hi)/hi/hi.css", ...SHEETS])("%s lists the Hindi font wherever it lists Inter", (sheet) => {
    const css = readFileSync(new URL(sheet, import.meta.url), "utf8");
    const stacks = css.split("\n").filter((line) => line.includes("var(--font-inter)") && !line.startsWith(".lp-wordmark"));
    expect(stacks.filter((line) => !line.includes("var(--font-devanagari)"))).toEqual([]);
  });
});
