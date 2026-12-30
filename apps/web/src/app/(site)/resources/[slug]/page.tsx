import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ClosingCta } from "@/components/site/closing-cta";
import { Eyebrow } from "@/components/site/eyebrow";
import { PageHero } from "@/components/site/page-hero";
import { GUIDES, guideBySlug } from "@/lib/site/guides";
import { articleJsonLd, pageMetadata } from "@/lib/site/seo";
import { devanagari } from "../../../fonts";

type Props = { params: Promise<{ slug: string }> };

// Only the four guides exist; any other address is a 404.
export const dynamicParams = false;
export const generateStaticParams = () => GUIDES.map((g) => ({ slug: g.slug }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const g = guideBySlug((await params).slug);
  return g ? pageMetadata({ path: `/resources/${g.slug}`, title: g.title, description: g.description }) : {};
}

const dateLabel = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

// One guide: the English text in the legal pages' reading column, then a short Hindi summary.
// Static; no script of its own except the Article data for search.
export default async function GuidePage({ params }: Props) {
  const g = guideBySlug((await params).slug);
  if (!g) notFound();
  const others = GUIDES.filter((o) => o.slug !== g.slug);
  return (
    <div className="hm">
      <PageHero crumb={g.title} eyebrow="Guide" title={g.title} lede={g.intro} meta={`Last updated: ${dateLabel(g.updated)}`} />

      <section className="hm-band hm-paper" aria-label={g.title}>
        <div className="hm-wrap">
          <article className="ds-article">
            {g.sections.map((s) => (
              <section key={s.id} id={s.id} aria-labelledby={`${s.id}-h`}>
                <h2 id={`${s.id}-h`}>{s.title}</h2>
                {s.paragraphs?.map((p) => <p key={p}>{p}</p>)}
                {s.bullets ? <ul>{s.bullets.map((b) => <li key={b}>{b}</li>)}</ul> : null}
                {s.steps ? <ol>{s.steps.map((b) => <li key={b}>{b}</li>)}</ol> : null}
              </section>
            ))}
            <section id="in-alarsio" aria-labelledby="in-alarsio-h">
              <h2 id="in-alarsio-h">How Alarsio helps</h2>
              <p>{g.alarsio}</p>
              <p><Link href="/demo">Book a free demo</Link> to see it on your own sites.</p>
            </section>
            <section id="hindi" lang="hi" className={`da-hi ${devanagari.variable}`} aria-labelledby="hindi-h">
              <h2 id="hindi-h">{g.hindi.title}</h2>
              <ul>{g.hindi.points.map((p) => <li key={p}>{p}</li>)}</ul>
            </section>
          </article>
        </div>
      </section>

      <section className="hm-band" aria-labelledby="more-title">
        <div className="hm-wrap">
          <Eyebrow>More guides</Eyebrow>
          <h2 id="more-title" className="lp-display hm-h2">Keep reading.</h2>
          <ul className="hm-grid hm-grid-3">
            {others.map((o) => (
              <li key={o.slug} className="hm-card hm-rev">
                <h3>{o.title}</h3>
                <p>{o.description}</p>
                <Link className="pg-link" href={`/resources/${o.slug}`}>Read the guide →</Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <ClosingCta />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: articleJsonLd({ path: `/resources/${g.slug}`, title: g.title, description: g.description, updated: g.updated }) }} />
    </div>
  );
}
