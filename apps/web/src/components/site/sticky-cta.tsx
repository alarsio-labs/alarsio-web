import Link from "next/link";
import { CTA } from "@/lib/landing/content";

// A thumb-height call to action pinned to the bottom of the screen on phones. CSS only: it sticks
// while its place in the page is below the screen, and rests under the footer at the end.
// Hidden from 700 px up, and on the demo page itself (.lp-stick in app/landing.css).
export function StickyCta() {
  return (
    <div className="lp-stick">
      <p>Free during the pilot</p>
      <Link href={CTA.primary.href} className="lp-pill lp-pill-red">{CTA.primary.label} →</Link>
    </div>
  );
}
