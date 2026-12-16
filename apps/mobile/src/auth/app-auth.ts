// The app's one auth client and the sign-out the header, Help and about, and
// the "use the web" screen all share. Owner: Identity (#56, ADR-031).

import type { AppRole } from '@alarsio/types';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { openAuthSessionAsync } from 'expo-web-browser';

import { readPublicConfig } from '../config/public-config';
import { openAppDb, recoverAppDbWipe, wipeAppDb } from '../lib/app-db';
import { AUTH_STORAGE_KEY, authStorage, getSupabase } from '../lib/supabase';
import { countByStatus } from '../sync/outbox';
import { createAvatarApi } from './avatar';
import { expoAvatarFiles, pickAvatar, supabaseAvatarRemote } from './avatar-device';
import { supabaseAuthClient } from './auth-client';
import { callChangePassword, type ChangePasswordResult } from './change-password';
import { callDeleteMyAccount, type DeleteResult } from './delete-account';
import { signInWithGoogle, type GoogleResult } from './google-sign-in';
import { fetchProfile, saveProfile, type Profile } from './profile';
import { expoPushDevice } from '../notifications/push-device';
import { pushIsOn, syncPush, turnPushOff, turnPushOn } from '../notifications/push';
import { clearAccessCache, fetchCaptureAccess, fetchRoles, type CaptureAccess } from './role';

export const config = readPublicConfig();
let startupWipe: Promise<void> | undefined;
const finishStartupWipe = () => {
  startupWipe ??= recoverAppDbWipe(async () => {
    console.warn('[alarsio-diag] startup wipe is pending: removing the stored session');
    await authStorage.removeItem(AUTH_STORAGE_KEY);
    await clearAccessCache(AsyncStorage);
  }).catch((error: unknown) => {
    console.warn('[alarsio-diag] startup wipe failed; this session read is refused', error);
    startupWipe = undefined;
    throw error;
  });
  return startupWipe;
};
const supabase = config.ok ? getSupabase(config.config, finishStartupWipe) : undefined;
export const auth = supabase ? supabaseAuthClient(supabase, authStorage, AUTH_STORAGE_KEY) : undefined;

export async function unsentCounts(userId: string) {
  const c = await countByStatus(await openAppDb(), userId);
  return { waiting: c.pending + c.syncing + c.failed, needFix: c.conflict + c.rejected };
}

// The profile picture: the bucket as the signed-in user, and a copy in encrypted device storage.
const avatarRemote = supabase ? supabaseAvatarRemote(supabase) : undefined;
export const avatar = createAvatarApi(
  avatarRemote ?? { signedUrl: async () => null, upload: async () => false, remove: async () => false },
  expoAvatarFiles,
  pickAvatar,
);

// ADR-070: explicit sign-out wipes offline work, photo bytes, and the cached role.
export const signOutKeepingNothingBehind = () =>
  auth
    ? wipeAppDb(async () => {
        try {
          // While the session is still valid: the server stops notifying this phone for this person.
          if (supabase) await turnPushOff(supabase, AsyncStorage, false);
          await auth.signOut();
        } finally {
          avatar.clear();
          await clearAccessCache(AsyncStorage);
        }
      })
    : Promise.resolve();

// The role read goes through the user's own session; RLS decides what comes back.
export const fetchAccessForUser = (userId: string): Promise<CaptureAccess> =>
  supabase ? fetchCaptureAccess(supabase, userId) : Promise.reject(new Error('No configuration'));

export const fetchRolesForUser = (userId: string): Promise<AppRole[]> =>
  supabase ? fetchRoles(supabase, userId) : Promise.reject(new Error('No configuration'));

export const fetchProfileForUser = (userId: string): Promise<Profile> =>
  supabase ? fetchProfile(supabase, userId) : Promise.reject(new Error('No configuration'));

export const saveProfileForUser = (userId: string, profile: Profile): Promise<Profile> =>
  supabase ? saveProfile(supabase, userId, profile) : Promise.reject(new Error('No configuration'));

export const deleteMyAccount = (userId: string): Promise<DeleteResult> =>
  supabase && avatarRemote ? callDeleteMyAccount(supabase, () => avatarRemote.remove(userId)) : Promise.resolve('failed');

// Notifications (ADR-075): on by default, one switch in Settings for this phone.
export const registerPushOnPhone = () => (supabase ? syncPush(supabase, expoPushDevice, AsyncStorage) : Promise.resolve());

export const isPushOn = () => pushIsOn(AsyncStorage);

export const setPushOn = async (on: boolean) => {
  if (!supabase) return 'failed' as const;
  if (on) return turnPushOn(supabase, expoPushDevice, AsyncStorage);
  await turnPushOff(supabase, AsyncStorage, true);
  return 'off' as const;
};

export const signInWithGoogleOnPhone = (): Promise<GoogleResult> =>
  supabase ? signInWithGoogle(supabase, openAuthSessionAsync) : Promise.resolve('failed');

export const changeMyPassword = (newPassword: string): Promise<ChangePasswordResult> =>
  supabase ? callChangePassword(supabase, newPassword) : Promise.resolve('failed');

// Asks the server again; sign-in with the same user changes nothing else.
export const checkPassword = async (user: { id: string; email: string }, password: string): Promise<boolean> => {
  const result = await auth?.signIn(user.email, password);
  return result?.ok === true && result.user.id === user.id;
};

export { AsyncStorage as accessStore };
