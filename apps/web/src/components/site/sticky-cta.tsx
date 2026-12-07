import Link from "next/link";
import { CTA } from "@/lib/landing/content";
import { HI_CTA } from "@/lib/landing/content-hi";

// A thumb-height call to action pinned to the bottom of the screen on phones. CSS only: it sticks
// while its place in the page is below the screen, and rests under the footer at the end.
// Hidden from 700 px up, and on the demo page itself (.lp-stick in app/landing.css).
export function StickyCta({ hi = false }: { hi?: boolean }) {
  const cta = hi ? HI_CTA.demo : CTA.primary;
  return (
    <div className="lp-stick">
      <p>{hi ? "पायलट के दौरान मुफ़्त" : "Free during the pilot"}</p>
      <Link href={cta.href} className="lp-pill lp-pill-red">{cta.label} →</Link>
    </div>
  );
}
