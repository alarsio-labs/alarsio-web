// Sign-in for the field app. Owner: Identity (Manish). Issue #56, ADR-031.
//
// Screens talk to an AuthClient, not to Supabase, so they are tested without a
// network. Supervisors are invited from the web dashboard and create their
// account there, so the phone only signs in and out.
//
// Field capture must not lose data (CLAUDE.md rule 6, ADR-084): a supervisor who signed in on site stays
// signed in through a restart with no signal, even after the access token has
// expired. Only a refresh the server refuses, or a sign-out, ends the session.

import { isAuthRetryableFetchError } from '@supabase/supabase-js';

import type { AlarsioClient } from '../lib/supabase';
import { AppState } from 'react-native';

export interface SignedInUser {
  id: string;
  email: string;
  /** Set only when the account is known to have no email sign-in, e.g. Google only. Such a person has no password. */
  noPassword?: true;
}

export type SignInResult = { ok: true; user: SignedInUser } | { ok: false; message: string };

export interface AuthClient {
  currentUser(): Promise<SignedInUser | null>;
  signIn(email: string, password: string): Promise<SignInResult>;
  /** Always ends this phone's session, online or not. */
  signOut(): Promise<void>;
  /** Called with the new user, or null, whenever the session changes. `ended` is true when the server, not the user, ended it. */
  onChange(listener: (user: SignedInUser | null, ended?: boolean) => void): () => void;
}

/** The part of the encrypted store sign-in needs. */
export interface SessionStore {
  getItem(key: string): Promise<string | null>;
  removeItem(key: string): Promise<void>;
}

/** A fixed message per failure, so nothing from the server is shown as-is. */
export function signInErrorMessage(error: { code?: string; status?: number; name?: string } | null): string {
  if (!error) return 'Could not sign in. Try again.';
  if (error.code === 'invalid_credentials') return 'Email or password is wrong.';
  if (error.code === 'email_not_confirmed') return 'Confirm your email first, using the link we sent.';
  if (error.code === 'over_request_rate_limit' || error.status === 429) {
    return 'Too many attempts. Wait a few minutes and try again.';
  }
  if (error.name === 'AuthRetryableFetchError' || error.status === 0) {
    return 'No connection. Sign in needs the internet once; after that the app works offline.';
  }
  return 'Could not sign in. Try again.';
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type RawUser = { id?: unknown; email?: unknown; identities?: unknown };

/** True only when the identity list is known and none of them is an email sign-in. */
function lacksPassword(identities: unknown): boolean {
  if (!Array.isArray(identities) || identities.length === 0) return false;
  return !identities.some((i) => typeof i === 'object' && i !== null && (i as { provider?: unknown }).provider === 'email');
}

function toUser(user: RawUser | null | undefined): SignedInUser | null {
  if (!user || typeof user.id !== 'string' || !UUID.test(user.id)) return null;
  const email = typeof user.email === 'string' ? user.email : '';
  return lacksPassword(user.identities) ? { id: user.id, email, noPassword: true } : { id: user.id, email };
}

/** The user in the stored session, read without the network. */
export async function readStoredUser(store: SessionStore, key: string): Promise<SignedInUser | null> {
  try {
    const raw = await store.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    return toUser((parsed as { user?: RawUser }).user);
  } catch {
    return null;
  }
}

export function supabaseAuthClient(supabase: AlarsioClient, store: SessionStore, storageKey: string): AuthClient {
  const listeners = new Set<(user: SignedInUser | null, ended?: boolean) => void>();
  const emit = (user: SignedInUser | null, ended = false) => {
    for (const listener of listeners) listener(user, ended);
  };
  // supabase-js also reports SIGNED_OUT for our own signOut; that one is not "ended by the server".
  let signingOut = false;

  // Supabase's Expo guide: refresh the token only while the app is in front.
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });

  const currentUser = async (): Promise<SignedInUser | null> => {
    const { data, error } = await supabase.auth.getSession();
    const user = toUser(data.session?.user);
    if (user) return user;
    // Offline with an expired token, getSession() gives null plus a retryable
    // error, but the session is still stored. Stay signed in as that user; the
    // token refreshes when the signal is back. A refusal from the server is not
    // retryable, and supabase-js has already removed the session then.
    if (error && isAuthRetryableFetchError(error)) return readStoredUser(store, storageKey);
    return null;
  };

  supabase.auth.onAuthStateChange((event, session) => {
    const user = toUser(session?.user);
    if (user) emit(user);
    else if (event === 'SIGNED_OUT') emit(null, !signingOut);
    // A null INITIAL_SESSION or failed refresh may only mean "no signal":
    // ask currentUser, which knows the difference.
    else void currentUser().then((u) => emit(u, u === null && !signingOut), () => emit(null, !signingOut));
  });

  return {
    currentUser,

    async signIn(email, password) {
      const trimmed = email.trim().toLowerCase();
      if (trimmed === '' || password === '') return { ok: false, message: 'Enter your email and password.' };
      try {
        const { data, error } = await supabase.auth.signInWithPassword({ email: trimmed, password });
        const user = toUser(data.user);
        if (error || !user) return { ok: false, message: signInErrorMessage(error) };
        return { ok: true, user };
      } catch {
        return { ok: false, message: signInErrorMessage({ status: 0 }) };
      }
    },

    async signOut() {
      // 'local' ends only this phone's session. Offline with an expired token,
      // supabase-js returns an error before it removes the stored session, so
      // remove it ourselves: on a shared phone the next person's records must
      // never be saved under this user (ADR-020).
      signingOut = true;
      try {
        await supabase.auth.signOut({ scope: 'local' });
      } catch {
        // A failed remote sign-out still ends the local session.
      }
      try {
        await store.removeItem(storageKey);
        emit(null);
      } finally {
        signingOut = false;
      }
    },

    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
