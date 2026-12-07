import { describe, expect, it } from "vitest";
import robots, { PRIVATE_PATHS } from "@/app/robots";
import sitemap, { PAGES } from "@/app/sitemap";
import { hiPath } from "./locale";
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

describe("hreflang", () => {
  it("names both languages on a page that has a Hindi twin, and the same set on the twin", () => {
    const languages = { "en-IN": "/pricing", "hi-IN": "/hi/pricing", "x-default": "/pricing" };
    expect(pageMetadata({ path: "/pricing", title: "Pricing", description: "d" }).alternates).toEqual({ canonical: "/pricing", languages });
    expect(pageMetadata({ path: "/hi/pricing", title: "क़ीमत", description: "d" }).alternates).toEqual({ canonical: "/hi/pricing", languages });
  });

  it("maps the home page to /hi, and marks the Hindi page's locale", () => {
    expect(pageMetadata({ path: "/", title: "t", description: "d" }).alternates?.languages).toMatchObject({ "hi-IN": "/hi" });
    expect(pageMetadata({ path: "/hi", title: "t", description: "d" }).openGraph).toMatchObject({ locale: "hi_IN" });
  });

  it("adds no alternates to a page with no Hindi twin", () => {
    expect(pageMetadata({ path: "/about", title: "About", description: "d" }).alternates?.languages).toBeUndefined();
  });
});

describe("sitemap", () => {
  const entries = sitemap();

  it("lists every public page once, with a last-changed date", () => {
    expect(entries).toHaveLength(PAGES.length);
    expect(new Set(entries.map((e) => e.url)).size).toBe(entries.length);
    for (const e of entries) expect(e.lastModified).toBeInstanceOf(Date);
  });

  it("lists each Hindi page next to its English twin", () => {
    const paths = entries.map((e) => new URL(e.url).pathname);
    for (const p of ["/", "/pricing", "/download", "/contact"]) expect(paths).toContain(hiPath(p));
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
