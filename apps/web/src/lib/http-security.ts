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

export function contentSecurityPolicy(nonce?: string): string {
  const origin = configuredOrigin(process.env.NEXT_PUBLIC_SUPABASE_URL)?.origin;
  return [
    "default-src 'self'",
    nonce ? `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'` : "script-src 'self' 'unsafe-inline'",
    nonce ? `style-src 'self' 'nonce-${nonce}'; style-src-attr 'unsafe-inline'` : "style-src 'self' 'unsafe-inline'",
    `img-src ${["'self'", "data:", "blob:", origin].filter(Boolean).join(" ")}`,
    "media-src 'self'",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests"
  ].join("; ");
}
