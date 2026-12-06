// "Continue with Google" on the phone. Owner: Identity (Manish). ADR-074.
//
// Supabase makes the Google link, the phone shows it in the system browser, and Google sends
// the person back to alarsio://auth/callback with a one-time code. The code is swapped for a
// session here. Needs the internet, like every first sign-in.

import type { SupabaseClient } from '@supabase/supabase-js';

export const GOOGLE_REDIRECT = 'alarsio://auth/callback';

export type GoogleResult = 'signedIn' | 'cancelled' | 'failed';

/** expo-web-browser's openAuthSessionAsync, passed in so tests need no browser. */
export type OpenAuthSession = (url: string, redirectUrl: string) => Promise<{ type: string; url?: string }>;

// Read by hand: React Native's URL class does not support search params fully.
const param = (url: string, name: string) =>
  url.match(new RegExp(`[?&#]${name}=([^&#]*)`))?.[1];

export async function signInWithGoogle(supabase: SupabaseClient, open: OpenAuthSession): Promise<GoogleResult> {
  try {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: GOOGLE_REDIRECT, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
    });
    if (error || !data.url) return 'failed';

    const result = await open(data.url, GOOGLE_REDIRECT);
    if (result.type !== 'success' || !result.url) return 'cancelled';

    if (param(result.url, 'error') !== undefined) {
      return param(result.url, 'error') === 'access_denied' ? 'cancelled' : 'failed';
    }
    const code = param(result.url, 'code');
    if (!code) return 'failed';

    const { error: swapError } = await supabase.auth.exchangeCodeForSession(decodeURIComponent(code));
    return swapError ? 'failed' : 'signedIn';
  } catch {
    return 'failed';
  }
}
