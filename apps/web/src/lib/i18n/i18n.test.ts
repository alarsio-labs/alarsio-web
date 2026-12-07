import { describe, expect, it } from "vitest";
import { KNOWN_STATUS } from "@/lib/app/status";
import { en } from "./en";
import { hi } from "./hi";
import { langFromHeader, parseLang, statusLabel, t, type Key } from "./index";

const keys = Object.keys(en) as Key[];
const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();

describe("dictionaries", () => {
  it("Hindi has exactly the keys English has", () => {
    expect(Object.keys(hi).sort()).toEqual([...keys].sort());
  });

  it("no string is empty, and Hindi keeps the same {placeholders}", () => {
    for (const key of keys) {
      expect(en[key].trim(), key).not.toBe("");
      expect(hi[key].trim(), key).not.toBe("");
      expect({ key, p: placeholders(hi[key]) }).toEqual({ key, p: placeholders(en[key]) });
    }
  });

  it("every .one plural key has a matching .other, and the reverse", () => {
    for (const key of keys) {
      const base = key.slice(0, -4);
      if (key.endsWith(".one") && !(`${base}.many` in en)) expect(`${base}.other` in en, key).toBe(true);
      if (key.endsWith(".other")) expect(`${key.slice(0, -6)}.one` in en, key).toBe(true);
    }
  });

  it("every status word the chips know has a Hindi word", () => {
    for (const word of KNOWN_STATUS) expect(`status.${word}` in hi, word).toBe(true);
  });
});

describe("t and statusLabel", () => {
  it("fills placeholders and leaves unknown ones", () => {
    expect(t("en", "nav.pages", { section: "Today" })).toBe("Today pages");
    expect(t("hi", "nav.pages", { section: "आज" })).toBe("आज के पेज");
    expect(t("en", "nav.pages")).toBe("{section} pages");
  });

  it("keeps the caller's English word, and translates only in Hindi", () => {
    expect(statusLabel("en", "Needs approval")).toBe("Needs approval");
    expect(statusLabel("hi", "Needs approval")).toBe(hi["status.needs approval"]);
    expect(statusLabel("hi", "Settled word")).toBe("Settled word");
  });
});

describe("language choice", () => {
  it("accepts only en and hi", () => {
    expect(parseLang("hi")).toBe("hi");
    expect(parseLang("fr")).toBeNull();
    expect(parseLang(undefined)).toBeNull();
  });

  it("uses Hindi for a browser whose first language is Hindi, else English", () => {
    expect(langFromHeader("hi-IN,hi;q=0.9,en;q=0.8")).toBe("hi");
    expect(langFromHeader("en-IN,hi;q=0.9")).toBe("en");
    expect(langFromHeader(null)).toBe("en");
  });
});
