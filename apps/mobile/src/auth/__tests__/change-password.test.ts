import { callChangePassword } from '../change-password';

type Err = { code?: string } | null;

const client = (updateUser: Err | 'throws', others: Err = null) => {
  const calls: string[] = [];
  const supabase = {
    auth: {
      updateUser: jest.fn(async () => {
        calls.push('updateUser');
        if (updateUser === 'throws') throw new Error('offline');
        return { error: updateUser };
      }),
      signOut: jest.fn(async ({ scope }: { scope: string }) => (calls.push(`signOut:${scope}`), { error: others })),
    },
  };
  return { supabase: supabase as never, calls };
};

describe('callChangePassword', () => {
  it('refuses a short or blank password without calling the server', async () => {
    const { supabase, calls } = client(null);
    expect(await callChangePassword(supabase, 'short')).toBe('weak');
    expect(await callChangePassword(supabase, ' '.repeat(12))).toBe('weak');
    expect(calls).toEqual([]);
  });

  it('changes the password, then signs out the other devices only', async () => {
    const { supabase, calls } = client(null);
    expect(await callChangePassword(supabase, 'a-new-password-9')).toBe('changed');
    expect(calls).toEqual(['updateUser', 'signOut:others']);
  });

  it('maps the server refusals', async () => {
    expect(await callChangePassword(client({ code: 'weak_password' }).supabase, 'a-new-password-9')).toBe('weak');
    expect(await callChangePassword(client({ code: 'x' }).supabase, 'a-new-password-9')).toBe('failed');
  });

  it('does not sign out other devices when the change failed', async () => {
    const { supabase, calls } = client({ code: 'x' });
    await callChangePassword(supabase, 'a-new-password-9');
    expect(calls).toEqual(['updateUser']);
  });

  it('says so when the other devices could not be signed out', async () => {
    expect(await callChangePassword(client(null, { code: 'x' }).supabase, 'a-new-password-9')).toBe('othersStillSignedIn');
  });

  it('says failed when the call throws, e.g. no network', async () => {
    expect(await callChangePassword(client('throws').supabase, 'a-new-password-9')).toBe('failed');
  });
});
