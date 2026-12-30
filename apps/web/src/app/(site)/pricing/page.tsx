import type { Metadata } from "next";
import Link from "next/link";
import { ClosingCta } from "@/components/site/closing-cta";
import { Eyebrow } from "@/components/site/eyebrow";
import { PageHero } from "@/components/site/page-hero";
import { PRICING, STEPS } from "@/lib/landing/content";
import { faqJsonLd, pageMetadata } from "@/lib/site/seo";
import "./pricing.css";

export const metadata: Metadata = pageMetadata({
  path: "/pricing",
  title: "Pricing",
  description: "Alarsio is free during the pilot, with no card needed. Any fee is agreed with you in writing before it applies."
});

const n = (i: number) => String(i + 1).padStart(2, "0");

// Pricing in the About look (docs/DESIGN.md section 2b-i). The pilot is free and any later fee is agreed in
// writing; the only figure is the illustrative one in the FAQ. Static; no script of its own.
export default function PricingPage() {
  const { compare } = PRICING;
  return (
    <div className="hm">
      <PageHero crumb="Pricing" eyebrow={PRICING.eyebrow} title={PRICING.title} lede={PRICING.lede}>
        <div className="hm-actions">
          <Link href="/demo" className="lp-pill lp-pill-red">Book a free demo →</Link>
        </div>
      </PageHero>

      <section className="hm-band hm-paper" aria-labelledby="inc-title">
        <div className="hm-wrap">
          <Eyebrow>What you get</Eyebrow>
          <h2 id="inc-title" className="lp-display hm-h2">The pilot, in three lines.</h2>
          <ul className="hm-grid hm-grid-3">
            {PRICING.includes.map((c, i) => (
              <li key={c.title} className="hm-card hm-rev">
                <p className="hm-num">{n(i)}</p>
                <h3>{c.title}</h3>
                <p>{c.body}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="hm-band" aria-labelledby="how-title">
        <div className="hm-wrap">
          <Eyebrow>{STEPS.eyebrow}</Eyebrow>
          <h2 id="how-title" className="lp-display hm-h2">{STEPS.title}</h2>
          <ol className="hm-grid hm-grid-3">
            {STEPS.items.map((s, i) => (
              <li key={s.title} className="hm-card hm-rev">
                <p className="hm-num">{n(i)}</p>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="hm-band hm-paper" aria-labelledby="cmp-title">
        <div className="hm-wrap">
          <Eyebrow>Compared</Eyebrow>
          <h2 id="cmp-title" className="lp-display hm-h2">{compare.title}</h2>
          <div className="pr-scroll" role="region" aria-labelledby="cmp-title" tabIndex={0}>
            <table className="pr-table">
              <thead>
                <tr>
                  {compare.columns.map((c, i) => (
                    <th key={c} scope="col" className={i === 3 ? "pr-us" : undefined}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {compare.rows.map((r) => (
                  <tr key={r.label}>
                    <th scope="row">{r.label}</th>
                    {r.cells.map((c, i) => (
                      <td key={i} className={i === 2 ? "pr-us" : undefined}>{c}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="hm-section-lede">{compare.note}</p>
        </div>
      </section>

      <section className="hm-band" aria-labelledby="faq-title">
        <div className="hm-wrap hm-faq-grid">
          <div>
            <Eyebrow>Questions</Eyebrow>
            <h2 id="faq-title" className="lp-display hm-h2">Price, billing and accounts.</h2>
            <p className="hm-section-lede">
              Something else? <Link href="/contact">Write to us</Link>.
            </p>
          </div>
          <div className="hm-faq">
            {PRICING.faq.map((f) => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>
                  {f.a}
                  {f.link && <> <Link href={f.link.href}>{f.link.label}</Link></>}
                </p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <ClosingCta />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: faqJsonLd(PRICING.faq) }} />
    </div>
  );
}
