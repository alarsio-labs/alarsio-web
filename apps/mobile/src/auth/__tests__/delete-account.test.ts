import { callDeleteMyAccount } from '../delete-account';

const rpc = (result: () => Promise<{ error: { code: string } | null }>) => ({ rpc: jest.fn(result) }) as never;

describe('callDeleteMyAccount', () => {
  it('calls delete_my_account with no arguments and says deleted', async () => {
    const supabase = { rpc: jest.fn(async () => ({ error: null })) };
    expect(await callDeleteMyAccount(supabase as never)).toBe('deleted');
    expect(supabase.rpc).toHaveBeenCalledWith('delete_my_account');
  });

  it.each([
    ['PT422', 'soleOwner'],
    ['PT429', 'rateLimited'],
    ['28000', 'failed'],
    ['XX000', 'failed'],
  ])('maps %s to %s', async (code, expected) => {
    expect(await callDeleteMyAccount(rpc(async () => ({ error: { code } })))).toBe(expected);
  });

  it('says failed when the call throws, e.g. no network', async () => {
    expect(await callDeleteMyAccount(rpc(() => Promise.reject(new Error('offline'))))).toBe('failed');
  });
});
