// The signed-in person's own name and phone (ADR-068). Owner: Identity (Ishant).
// Read and written straight on `profiles`: RLS limits every query to the person's own row.

import type { SupabaseClient } from '@supabase/supabase-js';

export interface Profile {
  fullName: string;
  phone: string | null;
}

// The same rule as the database check (and workers.phone).
const PHONE = /^[0-9+][0-9 ()-]{5,19}$/;
export const NAME_MAX = 120;

export interface ProfileErrors {
  name?: 'required' | 'tooLong';
  phone?: 'invalid';
}

/** The input as it is saved: trimmed, with a blank phone as null. */
export function cleanProfile(input: { fullName: string; phone: string }): Profile {
  return { fullName: input.fullName.trim(), phone: input.phone.trim() || null };
}

export function profileErrors(input: Profile): ProfileErrors {
  const errors: ProfileErrors = {};
  if (input.fullName === '') errors.name = 'required';
  else if (input.fullName.length > NAME_MAX) errors.name = 'tooLong';
  if (input.phone !== null && !PHONE.test(input.phone)) errors.phone = 'invalid';
  return errors;
}

const COLUMNS = 'full_name, phone';

function toProfile(row: { full_name?: unknown; phone?: unknown } | null): Profile {
  if (!row || typeof row.full_name !== 'string') throw new Error('No profile');
  return { fullName: row.full_name, phone: typeof row.phone === 'string' ? row.phone : null };
}

/** Throws when the read fails, e.g. offline. */
export async function fetchProfile(supabase: SupabaseClient, userId: string): Promise<Profile> {
  const { data, error } = await supabase.from('profiles').select(COLUMNS).eq('id', userId).maybeSingle();
  if (error) throw new Error(error.message);
  return toProfile(data);
}

/** Throws when the save fails; the row is read back, so a refused update never looks saved. */
export async function saveProfile(supabase: SupabaseClient, userId: string, profile: Profile): Promise<Profile> {
  const { data, error } = await supabase
    .from('profiles')
    .update({ full_name: profile.fullName, phone: profile.phone })
    .eq('id', userId)
    .select(COLUMNS)
    .single();
  if (error) throw new Error(error.message);
  return toProfile(data);
}
