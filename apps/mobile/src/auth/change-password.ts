// Change my password from the phone. Online only, never queued. Owner: Identity (Manish).
// The screen checks the current password first; this ends the person's other sessions after the change.

import type { SupabaseClient } from '@supabase/supabase-js';

export const MIN_PASSWORD_LENGTH = 12;

export type ChangePasswordResult = 'changed' | 'weak' | 'failed' | 'othersStillSignedIn';

export const isStrongEnough = (password: string): boolean => password.length >= MIN_PASSWORD_LENGTH && password.trim() !== '';

export async function callChangePassword(supabase: SupabaseClient, newPassword: string): Promise<ChangePasswordResult> {
  if (!isStrongEnough(newPassword)) return 'weak';
  try {
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) return error.code === 'weak_password' ? 'weak' : 'failed';
    // A lost phone must not stay signed in after the password changes.
    const { error: others } = await supabase.auth.signOut({ scope: 'others' });
    return others ? 'othersStillSignedIn' : 'changed';
  } catch {
    return 'failed';
  }
}
