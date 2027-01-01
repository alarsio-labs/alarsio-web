import Link from "next/link";
import { BrandMark } from "@/lib/brand-mark";

/** The Alarsio logo, linking home. */
export function Wordmark() {
  return (
    <Link href="/" className="lp-wordmark" aria-label="Alarsio, home">
      <BrandMark />
      Alarsio
    </Link>
  );
}
