// The app's one device database for this app session, shared by the home
// screen and sign-out. openDeviceDb runs recoverInterrupted, which must run
// once per app session (Nikhil, #67), so this memoises it.

import type { DeviceDb } from '../db/device-db';
import {
  clearDeviceWipe, deviceWipePending, eraseDeviceData, markDeviceWipe, openDeviceDb, type OpenDeviceDb,
} from '../db/open-device-db';

let dbPromise: Promise<OpenDeviceDb> | null = null;
let wipe: Promise<void> | null = null;

export function openAppDb(): Promise<DeviceDb> {
  if (wipe) return Promise.reject(new Error('Device storage is being cleared.'));
  dbPromise ??= openDeviceDb().catch((error: unknown) => {
    dbPromise = null;
    throw error;
  });
  return dbPromise;
}

/** Run before Supabase reads its stored session on a cold start. */
export async function recoverAppDbWipe(clearSession: () => Promise<void>): Promise<void> {
  if (!(await deviceWipePending())) return;
  await clearSession();
  await eraseDeviceData();
  await clearDeviceWipe();
}

export function wipeAppDb(signOut: () => Promise<void>): Promise<void> {
  if (wipe) return wipe;

  wipe = Promise.resolve().then(async () => {
    await markDeviceWipe();
    const current = await dbPromise?.catch(() => null);
    dbPromise = null;
    try {
      await signOut();
    } finally {
      await current?.close();
      await eraseDeviceData();
    }
    await clearDeviceWipe();
  }).finally(() => {
    wipe = null;
  });
  return wipe;
}
