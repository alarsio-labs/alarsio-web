import { afterEach, describe, expect, it, vi } from "vitest";
import { ctaLocation, linkEvent, track } from "./track";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("linkEvent", () => {
  it("sorts demo, WhatsApp and app download links", () => {
    expect(linkEvent("/demo", false)).toBe("demo_cta_click");
    expect(linkEvent("https://wa.me/917977239722?text=Hi", false)).toBe("whatsapp_click");
    expect(linkEvent("https://example.com/app", true)).toBe("apk_download_click");
    for (const href of ["/", "/demos", "/pricing", "tel:+917977239722"]) expect(linkEvent(href, false)).toBeNull();
  });
});

describe("ctaLocation", () => {
  const inside = (...matches: string[]) => ({ closest: (selector: string) => (matches.includes(selector) ? {} : null) });

  it("names the part of the page, and the menu before the header around it", () => {
    expect(ctaLocation(inside(".lp-menu", ".lp-head"))).toBe("menu");
    expect(ctaLocation(inside("#roles"))).toBe("roles");
    expect(ctaLocation(inside())).toBe("page");
  });
});

describe("track", () => {
  it("sends the page path and location to gtag", () => {
    const gtag = vi.fn();
    vi.stubGlobal("window", { location: { pathname: "/hi" }, gtag });
    vi.spyOn(console, "info").mockImplementation(() => {});
    track("demo_cta_click", { location: "hero" });
    expect(gtag).toHaveBeenCalledWith("event", "demo_cta_click", { page_path: "/hi", location: "hero" });
  });

  it("does not throw without gtag, or when gtag fails", () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.stubGlobal("window", { location: { pathname: "/demo" } });
    expect(() => track("demo_form_start")).not.toThrow();
    vi.stubGlobal("window", { location: { pathname: "/demo" }, gtag: () => { throw new Error("blocked"); } });
    expect(() => track("demo_form_submit")).not.toThrow();
  });
});
