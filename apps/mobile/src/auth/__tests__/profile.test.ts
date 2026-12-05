import { cleanProfile, fetchProfile, profileErrors, saveProfile } from '../profile';

const userId = '0a000000-0000-4000-8000-00000000000a';

// A tiny stand-in for the query builder: every call returns the builder, the last awaits to `result`.
function fakeSupabase(result: { data: unknown; error: { message: string } | null }) {
  const calls: [string, unknown][] = [];
  const builder: Record<string, unknown> = {};
  for (const name of ['select', 'update', 'eq']) {
    builder[name] = (arg: unknown) => (calls.push([name, arg]), builder);
  }
  builder.maybeSingle = () => Promise.resolve(result);
  builder.single = () => Promise.resolve(result);
  const supabase = { from: (table: string) => (calls.push(['from', table]), builder) };
  return { supabase: supabase as never, calls };
}

describe('profile', () => {
  it('trims the name and turns a blank phone into null', () => {
    expect(cleanProfile({ fullName: '  Asha ', phone: '  ' })).toEqual({ fullName: 'Asha', phone: null });
    expect(cleanProfile({ fullName: 'Asha', phone: ' 98765 43210 ' }).phone).toBe('98765 43210');
  });

  it.each([
    ['', null, { name: 'required' }],
    ['x'.repeat(121), null, { name: 'tooLong' }],
    ['Asha', '123', { phone: 'invalid' }],
    ['Asha', 'abc 123456', { phone: 'invalid' }],
    ['Asha', '+91 98765 43210', {}],
    ['Asha', null, {}],
    ['x'.repeat(120), '011 (2345)-6789', {}],
    ['Asha', '(011) 2345-6789', { phone: 'invalid' }],
  ])('checks %j / %j', (fullName, phone, expected) => {
    expect(profileErrors({ fullName, phone })).toEqual(expected);
  });

  it('reads the own profile row', async () => {
    const { supabase, calls } = fakeSupabase({ data: { full_name: 'Asha', phone: null }, error: null });
    expect(await fetchProfile(supabase, userId)).toEqual({ fullName: 'Asha', phone: null });
    expect(calls).toContainEqual(['from', 'profiles']);
    expect(calls).toContainEqual(['eq', 'id']);
  });

  it('throws when the read fails or finds no row', async () => {
    await expect(fetchProfile(fakeSupabase({ data: null, error: { message: 'offline' } }).supabase, userId)).rejects.toThrow('offline');
    await expect(fetchProfile(fakeSupabase({ data: null, error: null }).supabase, userId)).rejects.toThrow('No profile');
  });

  it('saves and reads the row back; a refused or empty update throws', async () => {
    const ok = fakeSupabase({ data: { full_name: 'Asha R', phone: '98765 43210' }, error: null });
    expect(await saveProfile(ok.supabase, userId, { fullName: 'Asha R', phone: '98765 43210' })).toEqual({
      fullName: 'Asha R',
      phone: '98765 43210',
    });
    expect(ok.calls).toContainEqual(['update', { full_name: 'Asha R', phone: '98765 43210' }]);
    await expect(saveProfile(fakeSupabase({ data: null, error: { message: 'no rows' } }).supabase, userId, { fullName: 'A', phone: null })).rejects.toThrow('no rows');
  });
});
