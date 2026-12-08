// Is a newer pilot build out? One small public request, made when More opens (ADR-079).
// It sends nothing about the person or the phone, and a phone with no signal just skips it.

import { WEB_URL } from './support';

export const APP_VERSION_URL = `${WEB_URL}/api/app-version`;

const VERSION = /^\d{1,4}(\.\d{1,4}){1,3}$/;

/** True only when both are plain dotted numbers and `latest` is the higher. */
export function isNewerVersion(latest: string, current: string): boolean {
  if (!VERSION.test(latest) || !VERSION.test(current)) return false;
  const a = latest.split('.').map(Number);
  const b = current.split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff !== 0) return diff > 0;
  }
  return false;
}

/** The newest version the web page names, or null for no signal, a slow answer or anything odd. */
export async function fetchLatestVersion(fetchImpl: typeof fetch = fetch, timeoutMs = 5000): Promise<string | null> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeoutMs);
  try {
    const res = await fetchImpl(APP_VERSION_URL, { signal: abort.signal });
    if (!res.ok) return null;
    const body: unknown = await res.json();
    const version = typeof body === 'object' && body !== null ? (body as { version?: unknown }).version : null;
    return typeof version === 'string' && VERSION.test(version) ? version : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
