// Delete my account (ADR-066). Owner: Identity (Manish).
// Verify eligibility before removing the avatar through Storage, then commit deletion.

import type { SupabaseClient } from '@supabase/supabase-js';

export type DeleteResult = 'deleted' | 'soleOwner' | 'rateLimited' | 'needsRecentSignIn' | 'failed';

function refusal(code: string): Exclude<DeleteResult, 'deleted'> {
  if (code === 'PT422') return 'soleOwner';
  if (code === 'PT429') return 'rateLimited';
  // The server wants a password sign-in in the last 5 minutes.
  if (code === 'PT401') return 'needsRecentSignIn';
  return 'failed';
}

export async function callDeleteMyAccount(
  supabase: SupabaseClient,
  removeAvatar: () => Promise<boolean>,
): Promise<DeleteResult> {
  try {
    const preflight = await supabase.rpc('prepare_my_account_deletion');
    if (preflight.error) return refusal(preflight.error.code);
    if (!(await removeAvatar())) return 'failed';
    const { error } = await supabase.rpc('delete_my_account');
    return error ? refusal(error.code) : 'deleted';
  } catch {
    return 'failed';
  }
}
