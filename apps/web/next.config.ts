import type { NextConfig } from "next";

// Signed-in and sign-in pages are not for search results. The header covers every route
// below without a layout per module.
const PRIVATE = [
  "dashboard", "overview", "attendance", "sites", "materials", "reports", "workers",
  "wages", "team", "export", "sign-in", "sign-up", "check-email", "invite", "auth"
];

// Enforced in production (docs/WEB-CHECK-PLAN.md W-01). `next dev` stays report-only: React's
// dev tools need eval, and a blocking policy would break local work.
// 'unsafe-inline' stays until scripts and styles carry a nonce. The web app runs every
// Supabase call on the server, so the browser only talks to this site. The one exception is
// images: report photos are Supabase Storage signed URLs shown in an <img>.
const SUPABASE_ORIGIN = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin : "";
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  `img-src ${["'self'", "data:", "blob:", SUPABASE_ORIGIN].filter(Boolean).join(" ")}`,
  "media-src 'self'",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests"
].join("; ");

const CSP_HEADER = process.env.NODE_ENV === "production" ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only";

const SECURITY_HEADERS = [
  { key: CSP_HEADER, value: CSP },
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
  experimental: { agentUpgrade: "security" },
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
