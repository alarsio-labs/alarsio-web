// The site's own origin, from NEXT_PUBLIC_SITE_URL (a deploy setting). One place, so the layout, the
// sitemap, robots and the structured data always agree.
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
