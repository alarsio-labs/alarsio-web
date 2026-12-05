// Delete my account (ADR-066). Owner: Identity (Manish).
// One online call. The database function is one transaction, so a refusal changes nothing.

import type { SupabaseClient } from '@supabase/supabase-js';

export type DeleteResult = 'deleted' | 'soleOwner' | 'rateLimited' | 'failed';

/** PT422: last owner of a company. PT429: too many tries. Anything else is "failed". */
export async function callDeleteMyAccount(supabase: SupabaseClient): Promise<DeleteResult> {
  try {
    const { error } = await supabase.rpc('delete_my_account');
    if (!error) return 'deleted';
    if (error.code === 'PT422') return 'soleOwner';
    if (error.code === 'PT429') return 'rateLimited';
    return 'failed';
  } catch {
    return 'failed';
  }
}
