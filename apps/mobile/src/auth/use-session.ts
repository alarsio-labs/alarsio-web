// The signed-in user for the app, from the stored session. Owner: Identity.

import { useEffect, useState } from 'react';

import type { AuthClient, SignedInUser } from './auth-client';

/** `ended`: the server ended a session this phone had, so Sign in can say so (ADR-078). */
export type SessionState = { kind: 'loading' } | { kind: 'signed_out'; ended?: true } | { kind: 'signed_in'; user: SignedInUser };

export function useSession(auth: AuthClient | undefined): SessionState {
  const [state, setState] = useState<SessionState>({ kind: 'loading' });

  useEffect(() => {
    if (!auth) return;
    let cancelled = false;
    const apply = (user: SignedInUser | null, ended = false) => {
      if (cancelled) return;
      setState((prev) => {
        if (user) return { kind: 'signed_in', user };
        // Only a phone that was signed in can have its session ended; a later null event keeps the notice.
        const wasIn = prev.kind === 'signed_in' || (prev.kind === 'signed_out' && prev.ended === true);
        return ended && wasIn ? { kind: 'signed_out', ended: true } : { kind: 'signed_out' };
      });
    };
    auth.currentUser().then(apply, () => apply(null));
    const unsubscribe = auth.onChange(apply);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [auth]);

  return state;
}
