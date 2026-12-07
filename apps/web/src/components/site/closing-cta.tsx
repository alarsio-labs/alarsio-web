import Link from "next/link";
import { CTA } from "@/lib/landing/content";
import { HI_CTA } from "@/lib/landing/content-hi";

// The home page's red closing band, shared by About, Download and Contact (docs/DESIGN.md 2b-i).
// The copy is CTA in lib/landing/content.ts (HI_CTA for the Hindi pages), so every page asks the same thing in the same words.
export function ClosingCta({ hi = false }: { hi?: boolean }) {
  const c = hi ? { ...HI_CTA, primary: HI_CTA.demo } : CTA;
  return (
    <section className="hm-cta" aria-labelledby="closing-cta-title">
      <div className="hm-wrap">
        <h2 id="closing-cta-title" className="lp-display hm-cta-title">{c.title}</h2>
        <p className="hm-cta-body">{c.body}</p>
        <div className="hm-actions">
          <Link href={c.primary.href} className="lp-pill lp-pill-ink">{c.primary.label} →</Link>
          <Link href={c.download.href} className="lp-pill lp-pill-line">{c.download.label}</Link>
        </div>
        <p className="hm-note">{c.note}</p>
      </div>
    </section>
  );
}
