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
/** A token whose unregister call did not finish. Tried again on the next sign-in. */
const PENDING_KEY = 'alarsio.push.unregister';
/** Sign-out must not wait on a bad connection. */
const UNREGISTER_WAIT_MS = 3000;

export async function pushIsOn(store: PushStore): Promise<boolean> {
  return (await store.getItem(OFF_KEY)) !== '1';
}

export async function turnPushOn(supabase: SupabaseClient, device: PushDevice, store: PushStore): Promise<PushResult> {
  try {
    const result = await device.getToken();
    // A leftover unregister for this same token would undo the registration below.
    if (result.kind === 'token' && (await store.getItem(PENDING_KEY)) === result.token) await store.removeItem(PENDING_KEY);
    await retryPendingUnregister(supabase, store);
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
  // Keep the token until the server confirms, so an offline sign-out can try again later.
  await store.setItem(PENDING_KEY, token);
  await store.removeItem(TOKEN_KEY);
  await unregisterPending(supabase, store, token);
}

async function unregisterPending(supabase: SupabaseClient, store: PushStore, token: string): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const answer = await Promise.race([
      supabase.rpc('unregister_push_token', { p_token: token }),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), UNREGISTER_WAIT_MS);
      }),
    ]);
    if (answer && !answer.error) await store.removeItem(PENDING_KEY);
  } catch {
    // Offline: the token stays in PENDING_KEY and the next sign-in tries again.
  } finally {
    clearTimeout(timer);
  }
}

/** Finishes an unregister that did not complete at sign-out. Runs before register_push_token. */
export async function retryPendingUnregister(supabase: SupabaseClient, store: PushStore): Promise<void> {
  const token = await store.getItem(PENDING_KEY);
  if (token) await unregisterPending(supabase, store, token);
}

/** On every sign-in: register this phone unless the person switched notifications off. */
export async function syncPush(supabase: SupabaseClient, device: PushDevice, store: PushStore): Promise<void> {
  if (await pushIsOn(store)) await turnPushOn(supabase, device, store);
  // With notifications off, an old unregister still has to finish.
  else await retryPendingUnregister(supabase, store);
}
