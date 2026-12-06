import type { SupabaseClient } from '@supabase/supabase-js';

import { pushIsOn, syncPush, turnPushOff, turnPushOn, type PushDevice, type PushStore, type TokenResult } from '../push';

const TOKEN = 'ExponentPushToken[abcdefghijkl]';

function memoryStore(initial: Record<string, string> = {}): PushStore & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: async (k) => data[k] ?? null,
    setItem: async (k, v) => void (data[k] = v),
    removeItem: async (k) => void delete data[k],
  };
}

const device = (result: TokenResult): PushDevice => ({ getToken: jest.fn(async () => result) });

function fakeSupabase(error: { code: string } | null = null) {
  const rpc = jest.fn(async () => ({ error }));
  return { rpc, supabase: { rpc } as unknown as SupabaseClient };
}

describe('turnPushOn', () => {
  it('registers the token and remembers it', async () => {
    const { rpc, supabase } = fakeSupabase();
    const store = memoryStore({ 'alarsio.push.off': '1' });

    expect(await turnPushOn(supabase, device({ kind: 'token', token: TOKEN }), store)).toBe('on');

    expect(rpc).toHaveBeenCalledWith('register_push_token', { p_token: TOKEN });
    expect(await pushIsOn(store)).toBe(true);
    expect(store.data['alarsio.push.token']).toBe(TOKEN);
  });

  it('does not call the server when the person refuses or the phone cannot make a token', async () => {
    const { rpc, supabase } = fakeSupabase();
    expect(await turnPushOn(supabase, device({ kind: 'denied' }), memoryStore())).toBe('denied');
    expect(await turnPushOn(supabase, device({ kind: 'failed' }), memoryStore())).toBe('failed');
    expect(rpc).not.toHaveBeenCalled();
  });

  it('fails, and keeps nothing, when the server refuses or there is no connection', async () => {
    const store = memoryStore();
    expect(await turnPushOn(fakeSupabase({ code: 'P0002' }).supabase, device({ kind: 'token', token: TOKEN }), store)).toBe('failed');
    expect(store.data).toEqual({});

    const offline = { rpc: jest.fn().mockRejectedValue(new TypeError('Network request failed')) } as unknown as SupabaseClient;
    expect(await turnPushOn(offline, device({ kind: 'token', token: TOKEN }), store)).toBe('failed');
  });
});

describe('turnPushOff', () => {
  it('unregisters the token, and keeps the switch off only when asked', async () => {
    const { rpc, supabase } = fakeSupabase();
    const store = memoryStore({ 'alarsio.push.token': TOKEN });

    await turnPushOff(supabase, store, true);

    expect(rpc).toHaveBeenCalledWith('unregister_push_token', { p_token: TOKEN });
    expect(await pushIsOn(store)).toBe(false);
    expect(store.data['alarsio.push.token']).toBeUndefined();
  });

  it('at sign-out it forgets the phone but leaves the choice alone', async () => {
    const store = memoryStore({ 'alarsio.push.token': TOKEN });
    await turnPushOff(fakeSupabase().supabase, store, false);
    expect(await pushIsOn(store)).toBe(true);
  });

  it('does nothing on the server when this phone has no token', async () => {
    const { rpc, supabase } = fakeSupabase();
    await turnPushOff(supabase, memoryStore(), false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('still finishes offline', async () => {
    const store = memoryStore({ 'alarsio.push.token': TOKEN });
    const offline = { rpc: jest.fn().mockRejectedValue(new TypeError('Network request failed')) } as unknown as SupabaseClient;
    await expect(turnPushOff(offline, store, false)).resolves.toBeUndefined();
  });
});

describe('syncPush', () => {
  it('registers on sign-in unless the person switched notifications off', async () => {
    const { rpc, supabase } = fakeSupabase();
    await syncPush(supabase, device({ kind: 'token', token: TOKEN }), memoryStore());
    expect(rpc).toHaveBeenCalledTimes(1);

    await syncPush(supabase, device({ kind: 'token', token: TOKEN }), memoryStore({ 'alarsio.push.off': '1' }));
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});
