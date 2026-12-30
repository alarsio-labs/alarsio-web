import type { PilotProof } from "@/lib/landing/pilot-proofs";

export function PilotProofCard({ companyLabel, beforeAfterMetric, ownerQuote }: PilotProof) {
  return (
    <figure className="hm-card">
      <p className="hm-num">{beforeAfterMetric}</p>
      <blockquote><p>“{ownerQuote}”</p></blockquote>
      <figcaption>{companyLabel}</figcaption>
    </figure>
  );
}
