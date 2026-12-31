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
