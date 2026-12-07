import { describe, expect, it } from "vitest";
import { enPath, hiPath, isHindi, otherLanguage } from "./locale";

describe("locale paths", () => {
  it("maps English paths to Hindi and back", () => {
    expect(hiPath("/")).toBe("/hi");
    expect(hiPath("/pricing")).toBe("/hi/pricing");
    expect(enPath("/hi")).toBe("/");
    expect(enPath("/hi/contact")).toBe("/contact");
  });

  it("does not take /history for a Hindi page", () => {
    expect(isHindi("/hi")).toBe(true);
    expect(isHindi("/hi/download")).toBe(true);
    expect(isHindi("/history")).toBe(false);
  });

  it("switches to the same page, or the Hindi home when there is no translation", () => {
    expect(otherLanguage("/pricing")).toMatchObject({ href: "/hi/pricing", lang: "hi-IN" });
    expect(otherLanguage("/about")).toMatchObject({ href: "/hi", lang: "hi-IN" });
    expect(otherLanguage("/hi/download")).toMatchObject({ href: "/download", label: "English", lang: "en-IN" });
    expect(otherLanguage("/hi")).toMatchObject({ href: "/" });
  });
});
