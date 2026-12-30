"use client";

import { useEffect } from "react";
import { ctaLocation, linkEvent, track } from "@/lib/site/track";

// One listener for every tracked link on the public pages, so the pages stay server components.
// It only watches: it never stops or delays the click.
export function ClickTracking() {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const link = e.target instanceof Element ? e.target.closest("a[href]") : null;
      if (!link) return;
      const event = linkEvent(link.getAttribute("href") ?? "", link.getAttribute("data-track") === "apk");
      if (event) track(event, { location: ctaLocation(link) });
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
  return null;
}
