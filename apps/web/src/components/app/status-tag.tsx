"use client";

import { toneFor, type StatusTone } from "@/lib/app/status";
import { useStatusLabel } from "./lang-provider";

// A status in the app's own words, as a chip with an icon (docs/DESIGN.md section 5).
// The tone follows the English word unless the caller gives one; the shown word follows the language.
export function StatusTag({ children, tone }: { children: string; tone?: StatusTone }) {
  const label = useStatusLabel();
  return <span className={`ax-tag ax-tag-${tone ?? toneFor(children)}`}>{label(children)}</span>;
}
