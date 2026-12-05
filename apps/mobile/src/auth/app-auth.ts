// The app's one auth client and the sign-out the header, Help and about, and
// the "use the web" screen all share. Owner: Identity (#56, ADR-031).

import type { AppRole } from '@alarsio/types';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { readPublicConfig } from '../config/public-config';
import { openAppDb } from '../lib/app-db';
import { AUTH_STORAGE_KEY, authStorage, getSupabase } from '../lib/supabase';
import { countByStatus } from '../sync/outbox';
import { createAvatarApi } from './avatar';
import { expoAvatarFiles, pickAvatar, supabaseAvatarRemote } from './avatar-device';
import { supabaseAuthClient } from './auth-client';
import { callDeleteMyAccount, type DeleteResult } from './delete-account';
import { fetchProfile, saveProfile, type Profile } from './profile';
import { clearAccessCache, fetchCaptureAccess, fetchRoles, type CaptureAccess } from './role';
import { signOutAndClearMirrors } from './sign-out';

export const config = readPublicConfig();
const supabase = config.ok ? getSupabase(config.config) : undefined;
export const auth = supabase ? supabaseAuthClient(supabase, authStorage, AUTH_STORAGE_KEY) : undefined;

export async function unsentCounts(userId: string) {
  const c = await countByStatus(await openAppDb(), userId);
  return { waiting: c.pending + c.syncing + c.failed, needFix: c.conflict + c.rejected };
}

// The profile picture: the bucket as the signed-in user, and a copy in the app's folder.
export const avatar = createAvatarApi(
  supabase ? supabaseAvatarRemote(supabase) : { signedUrl: async () => null, upload: async () => false, remove: async () => false },
  expoAvatarFiles,
  pickAvatar,
);

// Sign-out also clears the offline copy of sites, materials and roster, the cached role and the picture.
export const signOutKeepingNothingBehind = () =>
  auth
    ? signOutAndClearMirrors(auth.signOut, openAppDb, async () => {
        avatar.clear();
        await clearAccessCache(AsyncStorage);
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
  supabase ? callDeleteMyAccount(supabase, () => avatar.remove(userId)) : Promise.resolve('failed');

// Asks the server again; sign-in with the same user changes nothing else.
export const checkPassword = async (user: { id: string; email: string }, password: string): Promise<boolean> => {
  const result = await auth?.signIn(user.email, password);
  return result?.ok === true && result.user.id === user.id;
};

export { AsyncStorage as accessStore };
