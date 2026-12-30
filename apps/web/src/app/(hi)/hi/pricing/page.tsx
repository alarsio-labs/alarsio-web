import type { Metadata } from "next";
import Link from "next/link";
import { ClosingCta } from "@/components/site/closing-cta";
import { Eyebrow } from "@/components/site/eyebrow";
import { PageHero } from "@/components/site/page-hero";
import { HI_CTA, HI_HOME, HI_PRICING } from "@/lib/landing/content-hi";
import { faqJsonLd, pageMetadata } from "@/lib/site/seo";
import "../../../(site)/pricing/pricing.css";

export const metadata: Metadata = pageMetadata({
  path: "/hi/pricing",
  title: "क़ीमत",
  description: "पायलट के दौरान Alarsio मुफ़्त है और कार्ड की ज़रूरत नहीं। कोई भी फ़ीस लागू होने से पहले आपकी लिखित सहमति से तय होगी।"
});

const n = (i: number) => String(i + 1).padStart(2, "0");

// The Hindi twin of /pricing, with the same facts. Static; no script of its own.
export default function HindiPricing() {
  const { compare } = HI_PRICING;
  return (
    <div className="hm">
      <PageHero crumb={HI_PRICING.eyebrow} eyebrow={HI_PRICING.eyebrow} title={HI_PRICING.title} lede={HI_PRICING.lede} home={HI_CTA.home}>
        <div className="hm-actions">
          <Link href={HI_CTA.demo.href} className="lp-pill lp-pill-red">{HI_CTA.demo.label} →</Link>
        </div>
      </PageHero>

      <section className="hm-band hm-paper" aria-labelledby="inc-title">
        <div className="hm-wrap">
          <Eyebrow>आपको क्या मिलता है</Eyebrow>
          <h2 id="inc-title" className="lp-display hm-h2">पायलट, तीन बातों में।</h2>
          <ul className="hm-grid hm-grid-3">
            {HI_PRICING.includes.map((c, i) => (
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
          <Eyebrow>कैसे काम करता है</Eyebrow>
          <h2 id="how-title" className="lp-display hm-h2">{HI_HOME.steps.title}</h2>
          <ol className="hm-grid hm-grid-3">
            {HI_HOME.steps.items.map((s, i) => (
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
          <Eyebrow>तुलना</Eyebrow>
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
            <Eyebrow>सवाल</Eyebrow>
            <h2 id="faq-title" className="lp-display hm-h2">{HI_PRICING.faqTitle}</h2>
            <p className="hm-section-lede">
              और कुछ पूछना है? <Link href="/hi/contact">हमें लिखें</Link>।
            </p>
          </div>
          <div className="hm-faq">
            {HI_PRICING.faq.map((f) => (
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

      <ClosingCta hi />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: faqJsonLd(HI_PRICING.faq) }} />
    </div>
  );
}
