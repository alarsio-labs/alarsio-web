import Link from "next/link";
import { PilotProofCard } from "@/components/landing/pilot-proof-card";
import { Eyebrow } from "@/components/site/eyebrow";
import type { PILOT } from "@/lib/landing/content";
import type { PilotProof } from "@/lib/landing/pilot-proofs";

// The pilot band on / and /hi (docs/DESIGN.md section 2). Proof cards appear once there are any.
export function PilotSection({ content, proofs }: { content: typeof PILOT; proofs: PilotProof[] }) {
  return (
    <section id="pilot" className="hm-band" aria-labelledby="pilot-title">
      <div className="hm-wrap">
        <Eyebrow>{content.eyebrow}</Eyebrow>
        <h2 id="pilot-title" className="lp-display hm-h2">{content.title}</h2>
        <p className="hm-section-lede">{content.body}</p>
        <ol className="hm-grid hm-grid-4">
          {content.metrics.map((m, i) => (
            <li key={m.title} className="hm-card hm-rev">
              <p className="hm-num">{String(i + 1).padStart(2, "0")}</p>
              <h3>{m.title}</h3>
              <p>{m.body}</p>
            </li>
          ))}
        </ol>
        {proofs.length > 0 ? (
          <ul className="hm-grid hm-grid-3">
            {proofs.map((p) => <li key={p.companyLabel}><PilotProofCard {...p} /></li>)}
          </ul>
        ) : null}
        <p className="hm-section-lede">{content.invite}</p>
        <div className="hm-actions">
          <Link href={content.cta.href} className="lp-pill lp-pill-red">{content.cta.label} →</Link>
        </div>
      </div>
    </section>
  );
}
