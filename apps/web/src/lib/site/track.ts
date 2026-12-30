// Funnel events for the public pages, sent to Google Analytics. gtag exists only after a visitor
// accepts cookies (components/site/cookie-consent.tsx). The types leave no room for personal data:
// an event carries the page path and, for a demo link, where on the page it sits.

export type CtaLocation = "menu" | "header" | "hero" | "roles" | "closing" | "sticky" | "footer" | "page";

export type TrackEvent =
  | "demo_cta_click"
  | "demo_form_start"
  | "demo_form_submit"
  | "whatsapp_click"
  | "apk_download_click";

// First match wins, so the menu comes before the header that holds it.
const PLACES: [string, CtaLocation][] = [
  [".lp-menu", "menu"],
  [".lp-head", "header"],
  [".hm-hero, .pg-hero", "hero"],
  ["#roles", "roles"],
  [".hm-cta", "closing"],
  [".lp-stick", "sticky"],
  [".lp-sitefoot", "footer"]
];

export function ctaLocation(link: { closest(selector: string): unknown }): CtaLocation {
  return PLACES.find(([selector]) => link.closest(selector))?.[1] ?? "page";
}

/** The event a link click stands for, or null. `apk` marks a link that downloads the app. */
export function linkEvent(href: string, apk: boolean): TrackEvent | null {
  if (apk) return "apk_download_click";
  if (href.startsWith("https://wa.me/")) return "whatsapp_click";
  return /^\/demo($|[?#])/.test(href) ? "demo_cta_click" : null;
}

/** Never throws: a blocked or broken analytics script must not stop a form or a download. */
export function track(event: TrackEvent, params: { location?: CtaLocation } = {}): void {
  try {
    const data = { page_path: window.location.pathname, ...params };
    if (process.env.NODE_ENV !== "production") console.info("[track]", event, data);
    window.gtag?.("event", event, data);
  } catch {
    // Losing a count is fine.
  }
}
