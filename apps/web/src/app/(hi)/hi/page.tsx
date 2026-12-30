import type { Metadata } from "next";
import Link from "next/link";
import { PilotSection } from "@/components/landing/pilot-section";
import { ClosingCta } from "@/components/site/closing-cta";
import { Eyebrow } from "@/components/site/eyebrow";
import { HI_CTA, HI_HOME, HI_PILOT } from "@/lib/landing/content-hi";
import { PILOT_PROOFS } from "@/lib/landing/pilot-proofs";
import { faqJsonLd, pageMetadata } from "@/lib/site/seo";

export const metadata: Metadata = pageMetadata({
  path: "/hi",
  absolute: true,
  title: "Alarsio · साइट की हाज़िरी, रिपोर्ट और मज़दूरी का ऐप",
  description: "हाज़िरी, रोज़ की रिपोर्ट और सामान, नेटवर्क के बिना भी साइट पर दर्ज करें। मज़दूरी मंज़ूर हाज़िरी से बनती है। 2 से 20 साइट चलाने वाले भारतीय ठेकेदारों के लिए।"
});

const n = (i: number) => String(i + 1).padStart(2, "0");

// The Hindi home page: the English page's story in the same bands, without the English app mock-ups.
// The words are in lib/landing/content-hi.ts and still need a native speaker's review.
export default function HindiHome() {
  const { problems, features, steps, faq } = HI_HOME;
  return (
    <div className="hm">
      <section className="hm-band pg-hero" aria-labelledby="page-title">
        <div className="hm-wrap">
          <Eyebrow>{HI_HOME.eyebrow}</Eyebrow>
          <h1 id="page-title" className="lp-display hm-h1">{HI_HOME.title}</h1>
          <p className="hm-lede">{HI_HOME.lede}</p>
          <div className="hm-actions">
            <Link href={HI_CTA.demo.href} className="lp-pill lp-pill-red">{HI_CTA.demo.label} →</Link>
            <Link href={HI_CTA.download.href} className="lp-pill lp-pill-line">{HI_CTA.download.label}</Link>
          </div>
          <p className="hm-note">{HI_HOME.note}</p>
        </div>
      </section>

      <section className="hm-band hm-dark" aria-labelledby="problem-title">
        <div className="hm-wrap">
          <Eyebrow>समस्या</Eyebrow>
          <h2 id="problem-title" className="lp-display hm-h2">{problems.title}</h2>
          <ol className="hm-grid hm-grid-3">
            {problems.items.map((p, i) => (
              <li key={p.title} className="hm-card hm-card-dark hm-rev">
                <p className="hm-num">{n(i)}</p>
                <h3>{p.title}</h3>
                <p>{p.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="features" className="hm-band" aria-labelledby="features-title">
        <div className="hm-wrap">
          <Eyebrow>फ़ीचर</Eyebrow>
          <h2 id="features-title" className="lp-display hm-h2">{features.title}</h2>
          <ol className="hm-grid hm-grid-3">
            {features.items.map((f, i) => (
              <li key={f.title} className="hm-card hm-rev">
                <p className="hm-num">{n(i)}</p>
                <h3>{f.title}</h3>
                <p>{f.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="how" className="hm-band hm-paper" aria-labelledby="how-title">
        <div className="hm-wrap">
          <Eyebrow>कैसे काम करता है</Eyebrow>
          <h2 id="how-title" className="lp-display hm-h2">{steps.title}</h2>
          <ol className="hm-grid hm-grid-3">
            {steps.items.map((s, i) => (
              <li key={s.title} className="hm-card hm-rev">
                <p className="hm-num">चरण {n(i)}</p>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <PilotSection content={HI_PILOT} proofs={PILOT_PROOFS.hi} />

      <section id="faq" className="hm-band" aria-labelledby="faq-title">
        <div className="hm-wrap hm-faq-grid">
          <div>
            <Eyebrow>सवाल</Eyebrow>
            <h2 id="faq-title" className="lp-display hm-h2">{HI_HOME.faqTitle}</h2>
            <p className="hm-section-lede">
              और कुछ पूछना है? <Link href="/hi/contact">हमें लिखें</Link>।
            </p>
          </div>
          <div className="hm-faq">
            {faq.map((f) => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <ClosingCta hi />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: faqJsonLd(faq) }} />
    </div>
  );
}
