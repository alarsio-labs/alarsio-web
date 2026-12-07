import { describe, expect, it } from "vitest";
import sitemap from "@/app/sitemap";
import { GUIDES, guideBySlug } from "./guides";
import { articleJsonLd } from "./seo";

describe("guides", () => {
  it("has four guides with their own address, each with a Hindi summary", () => {
    expect(GUIDES).toHaveLength(4);
    expect(new Set(GUIDES.map((g) => g.slug)).size).toBe(4);
    for (const g of GUIDES) {
      expect(g.slug).toMatch(/^[a-z0-9-]+$/);
      expect(g.hindi.points.length).toBeGreaterThanOrEqual(4);
      expect(g.hindi.points.join("")).toMatch(/[ऀ-ॿ]/);
      expect(g.updated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("gives every section an id of its own and some content", () => {
    for (const g of GUIDES) {
      const ids = g.sections.map((s) => s.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const s of g.sections) expect((s.paragraphs?.length ?? 0) + (s.bullets?.length ?? 0) + (s.steps?.length ?? 0)).toBeGreaterThan(0);
    }
  });

  it("finds a guide by address, and no other", () => {
    expect(guideBySlug("how-to-calculate-daily-wages")?.title).toBe("How to calculate daily wages");
    expect(guideBySlug("nope")).toBeUndefined();
  });

  it("is listed in the sitemap, with the index", () => {
    const paths = sitemap().map((e) => new URL(e.url).pathname);
    expect(paths).toContain("/resources");
    for (const g of GUIDES) expect(paths).toContain(`/resources/${g.slug}`);
  });

  it("marks the wage example as sample figures", () => {
    const wages = guideBySlug("how-to-calculate-daily-wages");
    expect(JSON.stringify(wages)).toContain("Sample figures");
  });
});

describe("articleJsonLd", () => {
  const out = articleJsonLd({ path: "/resources/x", title: "A </script> title", description: "d", updated: "2026-12-07" });

  it("describes an Article by Alarsio, last changed on the guide's date", () => {
    const data = JSON.parse(out);
    expect(data["@type"]).toBe("Article");
    expect(data.author.name).toBe("Alarsio");
    expect(data.dateModified).toBe("2026-12-07");
    expect(data.mainEntityOfPage).toMatch(/\/resources\/x$/);
  });

  it("cannot close the script tag", () => {
    expect(out).not.toContain("</script>");
    expect(JSON.parse(out).headline).toBe("A </script> title");
  });
});
