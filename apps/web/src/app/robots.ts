import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site/url";

// Paths that need a signed-in user or are part of signing in. Not a lock: access control is RLS
// and the sign-in check, never this file.
export const PRIVATE_PATHS = [
  "/dashboard", "/overview", "/attendance", "/sites", "/materials", "/reports", "/workers", "/wages",
  "/team", "/settings", "/export", "/edits", "/advances", "/cash", "/payments", "/staff", "/account", "/sign-in", "/sign-up", "/check-email",
  "/forgot-password", "/update-password", "/link-expired", "/invite/", "/auth/"
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: PRIVATE_PATHS },
    sitemap: `${SITE_URL}/sitemap.xml`
  };
}
