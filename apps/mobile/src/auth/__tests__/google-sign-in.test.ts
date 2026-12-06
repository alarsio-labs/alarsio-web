import type { SupabaseClient } from '@supabase/supabase-js';

import { GOOGLE_REDIRECT, signInWithGoogle, type OpenAuthSession } from '../google-sign-in';

// A fake client that records the code swap. Nothing leaves the test.
function fake(over: { url?: string | null; startError?: boolean; swapError?: boolean } = {}) {
  const signInWithOAuth = jest.fn(async () => ({
    data: { url: over.url === undefined ? 'https://google.example/auth' : over.url },
    error: over.startError ? { code: 'x' } : null,
  }));
  const exchangeCodeForSession = jest.fn(async () => ({ error: over.swapError ? { code: 'bad' } : null }));
  return { signInWithOAuth, exchangeCodeForSession, supabase: { auth: { signInWithOAuth, exchangeCodeForSession } } as unknown as SupabaseClient };
}

const back = (url: string): OpenAuthSession => jest.fn(async () => ({ type: 'success', url }));

describe('signInWithGoogle', () => {
  it('opens the Google link, swaps the code and signs in', async () => {
    const f = fake();
    const open = back(`${GOOGLE_REDIRECT}?code=abc%2B1`);

    expect(await signInWithGoogle(f.supabase, open)).toBe('signedIn');

    expect(f.signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: { redirectTo: GOOGLE_REDIRECT, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
    });
    expect(open).toHaveBeenCalledWith('https://google.example/auth', GOOGLE_REDIRECT);
    expect(f.exchangeCodeForSession).toHaveBeenCalledWith('abc+1');
  });

  it('is cancelled when the person closes the browser or says no to Google', async () => {
    const f = fake();
    expect(await signInWithGoogle(f.supabase, async () => ({ type: 'cancel' }))).toBe('cancelled');
    expect(await signInWithGoogle(f.supabase, back(`${GOOGLE_REDIRECT}?error=access_denied`))).toBe('cancelled');
    expect(f.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it('fails on any other provider error, a missing code or a refused code', async () => {
    const f = fake();
    expect(await signInWithGoogle(f.supabase, back(`${GOOGLE_REDIRECT}?error=server_error`))).toBe('failed');
    expect(await signInWithGoogle(f.supabase, back(GOOGLE_REDIRECT))).toBe('failed');
    expect(f.exchangeCodeForSession).not.toHaveBeenCalled();

    const refused = fake({ swapError: true });
    expect(await signInWithGoogle(refused.supabase, back(`${GOOGLE_REDIRECT}?code=abc`))).toBe('failed');
  });

  it('fails, without opening the browser, when the sign-in cannot start', async () => {
    const open = jest.fn();
    expect(await signInWithGoogle(fake({ startError: true }).supabase, open)).toBe('failed');
    expect(await signInWithGoogle(fake({ url: null }).supabase, open)).toBe('failed');
    expect(open).not.toHaveBeenCalled();
  });

  it('fails when there is no connection', async () => {
    const f = fake();
    f.signInWithOAuth.mockRejectedValueOnce(new TypeError('Network request failed'));
    expect(await signInWithGoogle(f.supabase, jest.fn())).toBe('failed');
  });
});
