// The public (EXPO_PUBLIC_*) settings the app needs, read from apps/mobile/.env.local.
// Only the publishable key ever goes here. The service-role key never does.

export interface PublicConfig {
  supabaseUrl: string;
  supabasePublishableKey: string;
}

export type PublicConfigResult =
  | { ok: true; config: PublicConfig }
  | { ok: false; missing: string[] };

export function parsePublicConfig(values: {
  supabaseUrl: string | undefined;
  supabasePublishableKey: string | undefined;
}, allowLocalHttp = false): PublicConfigResult {
  const missing: string[] = [];
  const supabaseUrl = values.supabaseUrl?.trim() ?? '';
  const supabasePublishableKey = values.supabasePublishableKey?.trim() ?? '';

  const secureOrigin = /^https:\/\/[a-z0-9.-]+(?::[0-9]+)?\/?$/i.test(supabaseUrl);
  const localOrigin = allowLocalHttp && /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::[0-9]+)?\/?$/i.test(supabaseUrl);
  if (!secureOrigin && !localOrigin) missing.push('EXPO_PUBLIC_SUPABASE_URL');
  if (supabasePublishableKey === '') missing.push('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY');

  if (missing.length > 0) return { ok: false, missing };
  return { ok: true, config: { supabaseUrl, supabasePublishableKey } };
}

export function readPublicConfig(): PublicConfigResult {
  // Expo inlines an EXPO_PUBLIC_* value only when it is read as
  // process.env.NAME, so these must not be destructured or read dynamically.
  return parsePublicConfig({
    supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,
    supabasePublishableKey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  }, __DEV__);
}
