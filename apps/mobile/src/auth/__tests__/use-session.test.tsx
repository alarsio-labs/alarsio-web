import { act, renderHook } from '@testing-library/react-native';

import type { AuthClient, SignedInUser } from '../auth-client';
import { useSession } from '../use-session';

const A: SignedInUser = { id: '0a000000-0000-4000-8000-00000000000a', email: 'a@x.in' };

function fakeAuth(current: () => Promise<SignedInUser | null>) {
  let emit: (u: SignedInUser | null, ended?: boolean) => void = () => undefined;
  const unsubscribe = jest.fn();
  const auth: AuthClient = {
    currentUser: current,
    signIn: jest.fn(),
    signOut: jest.fn(),
    onChange: (l) => {
      emit = l;
      return unsubscribe;
    },
  };
  return { auth, emit: (u: SignedInUser | null, ended?: boolean) => emit(u, ended), unsubscribe };
}

describe('useSession', () => {
  it('goes from loading to signed in, then follows changes', async () => {
    const f = fakeAuth(async () => A);
    const { result } = await renderHook(() => useSession(f.auth));
    expect(result.current).toEqual({ kind: 'signed_in', user: A });
    await act(async () => f.emit(null));
    expect(result.current).toEqual({ kind: 'signed_out' });
  });

  it('is signed out when there is no user', async () => {
    const { auth } = fakeAuth(async () => null);
    const { result } = await renderHook(() => useSession(auth));
    expect(result.current).toEqual({ kind: 'signed_out' });
  });

  it('is signed out when reading the session fails', async () => {
    const { auth } = fakeAuth(() => Promise.reject(new Error('x')));
    const { result } = await renderHook(() => useSession(auth));
    expect(result.current).toEqual({ kind: 'signed_out' });
  });

  describe('session ended by the server (ADR-078)', () => {
    it('marks signed out as ended when a signed-in phone loses its session', async () => {
      const f = fakeAuth(async () => A);
      const { result } = await renderHook(() => useSession(f.auth));
      await act(async () => f.emit(null, true));
      expect(result.current).toEqual({ kind: 'signed_out', ended: true });
    });

    it('does not mark a phone that was never signed in', async () => {
      const f = fakeAuth(async () => null);
      const { result } = await renderHook(() => useSession(f.auth));
      await act(async () => f.emit(null, true));
      expect(result.current).toEqual({ kind: 'signed_out' });
    });

    it('does not mark the person\'s own sign-out', async () => {
      const f = fakeAuth(async () => A);
      const { result } = await renderHook(() => useSession(f.auth));
      await act(async () => f.emit(null, false));
      expect(result.current).toEqual({ kind: 'signed_out' });
    });

    it('keeps the notice through a second null event, and clears it on sign-in', async () => {
      const f = fakeAuth(async () => A);
      const { result } = await renderHook(() => useSession(f.auth));
      await act(async () => f.emit(null, true));
      await act(async () => f.emit(null, true));
      expect(result.current).toEqual({ kind: 'signed_out', ended: true });
      await act(async () => f.emit(A));
      expect(result.current).toEqual({ kind: 'signed_in', user: A });
    });
  });

  it('stops listening on unmount', async () => {
    const f = fakeAuth(async () => A);
    const { unmount } = await renderHook(() => useSession(f.auth));
    await act(async () => unmount());
    expect(f.unsubscribe).toHaveBeenCalled();
  });
});
