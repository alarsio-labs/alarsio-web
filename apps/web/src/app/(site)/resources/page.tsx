import type { Metadata } from "next";
import Link from "next/link";
import { ClosingCta } from "@/components/site/closing-cta";
import { Eyebrow } from "@/components/site/eyebrow";
import { PageHero } from "@/components/site/page-hero";
import { GUIDES } from "@/lib/site/guides";
import { pageMetadata } from "@/lib/site/seo";

export const metadata: Metadata = pageMetadata({
  path: "/resources",
  title: "Guides for contractors",
  description: "Plain guides for small contractors: site attendance without paper, daily wages, material stock control and the daily site report."
});

const n = (i: number) => String(i + 1).padStart(2, "0");

// An index of the guides (lib/site/guides.ts). Static; each guide is its own page.
export default function ResourcesPage() {
  return (
    <div className="hm">
      <PageHero
        crumb="Guides"
        eyebrow="Guides"
        title="Plain guides for site work"
        lede="Short guides for contractors running a few sites: attendance, wages, materials and reports. Each has a short summary in Hindi."
      />

      <section className="hm-band hm-paper" aria-labelledby="guides-title">
        <div className="hm-wrap">
          <Eyebrow>Four guides</Eyebrow>
          <h2 id="guides-title" className="lp-display hm-h2">Pick one to read.</h2>
          <ol className="hm-grid hm-grid-3">
            {GUIDES.map((g, i) => (
              <li key={g.slug} className="hm-card hm-rev">
                <p className="hm-num">{n(i)}</p>
                <h3>{g.title}</h3>
                <p>{g.description}</p>
                <Link className="pg-link" href={`/resources/${g.slug}`}>Read the guide →</Link>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <ClosingCta />
    </div>
  );
}
