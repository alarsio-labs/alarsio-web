import { gaId } from "./site/consent";

export function configuredOrigin(value: string | undefined): URL | undefined {
  if (!value) return undefined;
  const url = new URL(value);
  if (url.username || url.password || url.search || url.hash || url.pathname !== "/") {
    throw new Error("Configure an origin URL without credentials, path, query or fragment.");
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(process.env.NODE_ENV !== "production" && local && url.protocol === "http:")) {
    throw new Error("Configure an HTTPS origin. HTTP is available for local development on loopback.");
  }
  return url;
}

export const isProduction = () => process.env.NODE_ENV === "production";

export const authCookieOptions = () => ({ httpOnly: true, secure: isProduction(), sameSite: "lax" as const });

// The crash reporter's ingest host, taken from the DSN. A mistyped DSN adds nothing instead of breaking the site.
function crashIngestOrigin(): string | undefined {
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
  return dsn && URL.canParse(dsn) && new URL(dsn).protocol === "https:" ? new URL(dsn).origin : undefined;
}

// Google Analytics hosts. Only the static policy of the public pages gets them: GA never runs on
// the signed-in or sign-in pages, which carry a nonce.
const GA_SCRIPT = "https://www.googletagmanager.com";
const GA_COLLECT = [GA_SCRIPT, "https://*.google-analytics.com", "https://*.analytics.google.com"];

export function contentSecurityPolicy(nonce?: string): string {
  const origin = configuredOrigin(process.env.NEXT_PUBLIC_SUPABASE_URL)?.origin;
  const ga = !nonce && gaId() !== undefined;
  return [
    "default-src 'self'",
    nonce ? `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'` : ["script-src 'self' 'unsafe-inline'", ga && GA_SCRIPT].filter(Boolean).join(" "),
    nonce ? `style-src 'self' 'nonce-${nonce}'; style-src-attr 'unsafe-inline'` : "style-src 'self' 'unsafe-inline'",
    `img-src ${["'self'", "data:", "blob:", origin, ...(ga ? GA_COLLECT : [])].filter(Boolean).join(" ")}`,
    "media-src 'self'",
    "font-src 'self'",
    `connect-src ${["'self'", crashIngestOrigin(), ...(ga ? GA_COLLECT : [])].filter(Boolean).join(" ")}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests"
  ].join("; ");
}
