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

describe('an unregister that did not finish', () => {
  const PENDING = 'alarsio.push.unregister';
  const offline = () => ({ rpc: jest.fn().mockRejectedValue(new TypeError('Network request failed')) }) as unknown as SupabaseClient;

  it('keeps the token to try again when sign-out is offline or the server refuses', async () => {
    const store = memoryStore({ 'alarsio.push.token': TOKEN });
    await turnPushOff(offline(), store, false);
    expect(store.data[PENDING]).toBe(TOKEN);
    expect(store.data['alarsio.push.token']).toBeUndefined();

    const refused = memoryStore({ 'alarsio.push.token': TOKEN });
    await turnPushOff(fakeSupabase({ code: '42501' }).supabase, refused, false);
    expect(refused.data[PENDING]).toBe(TOKEN);
  });

  it('forgets the token once the server confirms', async () => {
    const store = memoryStore({ 'alarsio.push.token': TOKEN });
    await turnPushOff(fakeSupabase().supabase, store, false);
    expect(store.data[PENDING]).toBeUndefined();
  });

  it('is finished on the next sign-in, before the new token is registered', async () => {
    const OLD = 'ExponentPushToken[oldoldoldold]';
    const { rpc, supabase } = fakeSupabase();
    const store = memoryStore({ [PENDING]: OLD });

    await syncPush(supabase, device({ kind: 'token', token: TOKEN }), store);

    expect(rpc.mock.calls).toEqual([
      ['unregister_push_token', { p_token: OLD }],
      ['register_push_token', { p_token: TOKEN }],
    ]);
    expect(store.data[PENDING]).toBeUndefined();
  });

  it('is finished even when notifications are switched off on this phone', async () => {
    const { rpc, supabase } = fakeSupabase();
    const store = memoryStore({ [PENDING]: TOKEN, 'alarsio.push.off': '1' });
    await syncPush(supabase, device({ kind: 'token', token: TOKEN }), store);
    expect(rpc.mock.calls).toEqual([['unregister_push_token', { p_token: TOKEN }]]);
    expect(store.data[PENDING]).toBeUndefined();
  });

  it('stays for the next try while still offline', async () => {
    const OLD = 'ExponentPushToken[oldoldoldold]';
    const store = memoryStore({ [PENDING]: OLD });
    await syncPush(offline(), device({ kind: 'token', token: TOKEN }), store);
    expect(store.data[PENDING]).toBe(OLD);
  });

  it('does not unregister a token this phone is registering again', async () => {
    const { rpc, supabase } = fakeSupabase();
    const store = memoryStore({ [PENDING]: TOKEN });
    await syncPush(supabase, device({ kind: 'token', token: TOKEN }), store);
    expect(rpc.mock.calls).toEqual([['register_push_token', { p_token: TOKEN }]]);
    expect(store.data[PENDING]).toBeUndefined();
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
