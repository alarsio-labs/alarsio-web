import type { NextConfig } from "next";
import { contentSecurityPolicy } from "./src/lib/http-security";

// Signed-in and sign-in pages are not for search results. The header covers every route
// below without a layout per module.
const PRIVATE = [
  "dashboard", "overview", "attendance", "sites", "materials", "reports", "workers",
  "wages", "advances", "team", "export", "staff", "sign-in", "sign-up", "check-email", "forgot-password", "update-password",
  "link-expired", "invite", "auth"
];

// Enforced in production (docs/WEB-CHECK-PLAN.md W-01). `next dev` stays report-only: React's
// dev tools need eval, and a blocking policy would break local work.
// This is the static public policy. Proxy applies a nonce policy to private and auth pages.

const CSP_HEADER = process.env.NODE_ENV === "production" ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only";

const SECURITY_HEADERS = [
  { key: CSP_HEADER, value: contentSecurityPolicy() },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" }
];

// The video and its poster keep one name, so they are cached for a day, not for a year.
const VIDEO_CACHE = "public, max-age=86400, stale-while-revalidate=604800";

const config: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@alarsio/types"],
  // Room for one 4 MB document photo (ADR-095); the host refuses bodies over 4.5 MB.
  experimental: { agentUpgrade: "security", serverActions: { bodySizeLimit: "4.4mb" } },
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      { source: "/video/:path*", headers: [{ key: "Cache-Control", value: VIDEO_CACHE }] },
      ...PRIVATE.map((p) => ({
        source: `/${p}/:path*`,
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }]
      }))
    ];
  }
};

export default config;
