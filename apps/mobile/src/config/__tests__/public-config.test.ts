import { parsePublicConfig } from '../public-config';

describe('parsePublicConfig', () => {
  it('accepts both values', () => {
    expect(
      parsePublicConfig({
        supabaseUrl: 'https://example.supabase.co',
        supabasePublishableKey: 'sb_publishable_abc',
      }),
    ).toEqual({
      ok: true,
      config: {
        supabaseUrl: 'https://example.supabase.co',
        supabasePublishableKey: 'sb_publishable_abc',
      },
    });
  });

  it('names every missing value', () => {
    expect(parsePublicConfig({ supabaseUrl: undefined, supabasePublishableKey: undefined })).toEqual({
      ok: false,
      missing: ['EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY'],
    });
  });

  it('treats a blank value as missing', () => {
    expect(
      parsePublicConfig({ supabaseUrl: '   ', supabasePublishableKey: 'sb_publishable_abc' }),
    ).toEqual({ ok: false, missing: ['EXPO_PUBLIC_SUPABASE_URL'] });
  });

  it('only accepts plaintext for explicitly enabled local development', () => {
    const configFor = (supabaseUrl: string) => ({ supabaseUrl, supabasePublishableKey: 'fixture-key' });
    expect(parsePublicConfig(configFor('http://example.test'), true).ok).toBe(false);
    expect(parsePublicConfig(configFor('http://127.0.0.1:54321')).ok).toBe(false);
    expect(parsePublicConfig(configFor('http://127.0.0.1:54321'), true).ok).toBe(true);
    expect(parsePublicConfig(configFor('https://fixture@example.test')).ok).toBe(false);
  });
});
