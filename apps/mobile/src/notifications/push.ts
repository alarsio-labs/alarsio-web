// Push notifications on the phone (ADR-075). Owner: Identity (Manish).
//
// The server keeps this phone's Expo token on the signed-in person's profile and sends from the
// database. The phone only registers and unregisters. Notifications are on by default; one
// switch in Settings turns them off for this phone. Nothing here is needed for field work, so every
// failure ends quietly.

import type { SupabaseClient } from '@supabase/supabase-js';

export type TokenResult = { kind: 'token'; token: string } | { kind: 'denied' } | { kind: 'failed' };

/** The phone's side: permission and the Expo token. Passed in so tests need no native module. */
export interface PushDevice {
  getToken(): Promise<TokenResult>;
}

export interface PushStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export type PushResult = 'on' | 'denied' | 'failed';

const OFF_KEY = 'alarsio.push.off';
const TOKEN_KEY = 'alarsio.push.token';
/** Sign-out must not wait on a bad connection. */
const UNREGISTER_WAIT_MS = 3000;

export async function pushIsOn(store: PushStore): Promise<boolean> {
  return (await store.getItem(OFF_KEY)) !== '1';
}

export async function turnPushOn(supabase: SupabaseClient, device: PushDevice, store: PushStore): Promise<PushResult> {
  try {
    const result = await device.getToken();
    if (result.kind !== 'token') return result.kind;
    const { error } = await supabase.rpc('register_push_token', { p_token: result.token });
    if (error) return 'failed';
    await store.removeItem(OFF_KEY);
    await store.setItem(TOKEN_KEY, result.token);
    return 'on';
  } catch {
    return 'failed';
  }
}

/** Stops this phone's notifications for the signed-in person. `remember` keeps the switch off. */
export async function turnPushOff(supabase: SupabaseClient, store: PushStore, remember: boolean): Promise<void> {
  if (remember) await store.setItem(OFF_KEY, '1');
  const token = await store.getItem(TOKEN_KEY);
  if (!token) return;
  await store.removeItem(TOKEN_KEY);
  try {
    await Promise.race([
      supabase.rpc('unregister_push_token', { p_token: token }),
      new Promise((resolve) => setTimeout(resolve, UNREGISTER_WAIT_MS)),
    ]);
  } catch {
    // Offline: the next person to sign in on this phone takes the token over.
  }
}

/** On every sign-in: register this phone unless the person switched notifications off. */
export async function syncPush(supabase: SupabaseClient, device: PushDevice, store: PushStore): Promise<void> {
  if (await pushIsOn(store)) await turnPushOn(supabase, device, store);
}
