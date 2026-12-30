"use client";

import { SpeedInsights } from "@vercel/speed-insights/next";
import { scrubUrl } from "@/lib/speed/scrub-url";

// Page speed from real phones, sent to Vercel. A client file because beforeSend is a function.
export function PageSpeed() {
  return <SpeedInsights beforeSend={(event) => ({ ...event, url: scrubUrl(event.url) })} />;
}
