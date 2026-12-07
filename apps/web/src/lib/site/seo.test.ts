import { describe, expect, it } from "vitest";
import robots, { PRIVATE_PATHS } from "@/app/robots";
import sitemap, { PAGES } from "@/app/sitemap";
import { faqJsonLd, pageMetadata } from "./seo";

describe("faqJsonLd", () => {
  it("lists each question with its answer", () => {
    const data = JSON.parse(faqJsonLd([{ q: "Why?", a: "Because." }]));
    expect(data["@type"]).toBe("FAQPage");
    expect(data.mainEntity).toEqual([{ "@type": "Question", name: "Why?", acceptedAnswer: { "@type": "Answer", text: "Because." } }]);
  });

  it("cannot close the script tag", () => {
    expect(faqJsonLd([{ q: "</script>", a: "<b>" }])).not.toContain("<");
  });
});

describe("pageMetadata", () => {
  it("gives a page its own canonical, Open Graph and Twitter card", () => {
    const m = pageMetadata({ path: "/about", title: "About Us", description: "What we do." });
    expect(m.title).toBe("About Us");
    expect(m.alternates?.canonical).toBe("/about");
    expect(m.openGraph).toMatchObject({ url: "/about", title: "About Us | Alarsio", siteName: "Alarsio", locale: "en_IN" });
    expect(m.twitter).toMatchObject({ card: "summary_large_image", title: "About Us | Alarsio", description: "What we do." });
  });

  it("keeps the share image, which a page-level openGraph would otherwise drop", () => {
    const m = pageMetadata({ path: "/about", title: "About Us", description: "What we do." });
    expect(m.openGraph?.images).toEqual([expect.objectContaining({ url: "/opengraph-image", width: 1200, height: 630 })]);
    expect(m.twitter?.images).toEqual([expect.objectContaining({ url: "/opengraph-image" })]);
  });

  it("keeps an absolute title as written", () => {
    const m = pageMetadata({ path: "/", title: "Alarsio · Home", description: "d", absolute: true });
    expect(m.title).toEqual({ absolute: "Alarsio · Home" });
    expect(m.openGraph).toMatchObject({ title: "Alarsio · Home" });
  });
});

describe("sitemap", () => {
  const entries = sitemap();

  it("lists every public page once, with a last-changed date", () => {
    expect(entries).toHaveLength(PAGES.length);
    expect(new Set(entries.map((e) => e.url)).size).toBe(entries.length);
    for (const e of entries) expect(e.lastModified).toBeInstanceOf(Date);
  });

  it("holds no signed-in or sign-in page", () => {
    for (const e of entries) {
      const path = new URL(e.url).pathname;
      expect(PRIVATE_PATHS.some((p) => path === p || path.startsWith(`${p.replace(/\/$/, "")}/`))).toBe(false);
    }
  });
});

describe("robots", () => {
  it("allows the site, hides the private paths and points to the sitemap", () => {
    const r = robots();
    expect(r.rules).toMatchObject({ allow: "/", disallow: PRIVATE_PATHS });
    expect(r.sitemap).toMatch(/\/sitemap\.xml$/);
    expect(PRIVATE_PATHS).toEqual(expect.arrayContaining(["/dashboard", "/sign-in", "/account", "/advances"]));
  });
});
