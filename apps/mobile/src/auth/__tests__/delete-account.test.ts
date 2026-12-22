import { callDeleteMyAccount } from '../delete-account';

const rpc = (result: () => Promise<{ error: { code: string } | null }>) => ({ rpc: jest.fn(result) }) as never;

describe('callDeleteMyAccount', () => {
  it('checks eligibility, removes the avatar, then deletes', async () => {
    const calls: string[] = [];
    const supabase = { rpc: jest.fn(async (name: string) => (calls.push(name), { error: null })) };
    const remove = async () => (calls.push('remove'), true);
    expect(await callDeleteMyAccount(supabase as never, remove)).toBe('deleted');
    expect(calls).toEqual(['prepare_my_account_deletion', 'remove', 'delete_my_account']);
  });

  it.each([
    ['PT422', 'soleOwner'],
    ['PT429', 'rateLimited'],
    ['PT401', 'needsRecentSignIn'],
    ['28000', 'failed'],
    ['XX000', 'failed'],
  ])('maps %s to %s', async (code, expected) => {
    const remove = jest.fn(async () => true);
    expect(await callDeleteMyAccount(rpc(async () => ({ error: { code } })), remove)).toBe(expected);
    expect(remove).not.toHaveBeenCalled();
  });

  it('does not delete an account when Storage refuses to remove the avatar', async () => {
    const supabase = { rpc: jest.fn(async () => ({ error: null })) };
    expect(await callDeleteMyAccount(supabase as never, async () => false)).toBe('failed');
    expect(supabase.rpc.mock.calls).toEqual([['prepare_my_account_deletion']]);
  });

  it('says failed when the call throws, e.g. no network', async () => {
    expect(await callDeleteMyAccount(rpc(() => Promise.reject(new Error('offline'))), async () => true)).toBe('failed');
  });
});
