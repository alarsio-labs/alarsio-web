// The profile picture (ADR-067). Owner: Identity (Manish).
//
// One private file per person in the avatars bucket. The phone keeps a copy under the user's id so
// the header and Profile never wait on a network, and removes it on sign-out (shared phones,
// ADR-020). Any failure leaves the last picture, or the initials. Not in the outbox: a picture is not
// a record. The phone and the bucket are passed in, so this is tested without either.

import { createContext, useContext, useSyncExternalStore } from 'react';

export const AVATAR_BUCKET = 'avatars';
export const avatarPath = (userId: string) => `${userId}/avatar.jpg`;

export type ChangeResult = 'changed' | 'cancelled' | 'denied' | 'failed';

export interface AvatarRemote {
  /** A link that works for a minute, or null when there is no file or no connection. */
  signedUrl(userId: string): Promise<string | null>;
  upload(userId: string, bytes: Uint8Array): Promise<boolean>;
  remove(userId: string): Promise<boolean>;
}

export interface AvatarFiles {
  /** The kept copy, or null. */
  uri(userId: string): string | null;
  download(url: string, userId: string): Promise<string>;
  keep(userId: string, sourceUri: string): Promise<string>;
  read(uri: string): Promise<Uint8Array>;
  remove(userId: string): void;
  clearAll(): void;
}

export type AvatarPick = () => Promise<{ kind: 'picked'; uri: string } | { kind: 'cancelled' | 'denied' | 'failed' }>;

export interface AvatarApi {
  /** The picture of the signed-in person, or null for initials. */
  getUri(): string | null;
  subscribe(listener: () => void): () => void;
  /** Shows the kept copy at once, then looks for a newer one. Once per person until sign-out. */
  load(userId: string): Promise<void>;
  /** Looks for a newer picture now. Keeps the old one when offline. */
  refresh(userId: string): Promise<void>;
  change(userId: string): Promise<ChangeResult>;
  remove(userId: string): Promise<boolean>;
  /** Sign-out: deletes every kept copy and forgets the person. */
  clear(): void;
}

export function createAvatarApi(remote: AvatarRemote, files: AvatarFiles, pick: AvatarPick): AvatarApi {
  let uri: string | null = null;
  let owner: string | null = null;
  const loaded = new Set<string>();
  const listeners = new Set<() => void>();

  // A late answer for a person who has signed out must not show for the next one.
  const show = (userId: string, next: string | null) => {
    if (owner !== userId) return;
    uri = next;
    for (const listener of listeners) listener();
  };

  const refresh = async (userId: string) => {
    owner = userId;
    try {
      show(userId, files.uri(userId));
      const url = await remote.signedUrl(userId);
      // Signed out while waiting: write nothing for the old person.
      if (!url || owner !== userId) return;
      const next = await files.download(url, userId);
      if (owner === userId) show(userId, next);
      else files.remove(userId);
    } catch {
      // Offline, refused or unreadable: the kept copy, or the initials, stay.
    }
  };

  return {
    getUri: () => uri,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async load(userId) {
      if (loaded.has(userId)) return;
      loaded.add(userId);
      await refresh(userId);
    },
    refresh,
    async change(userId) {
      const picked = await pick();
      if (picked.kind !== 'picked') return picked.kind;
      try {
        // Upload first: a refused upload leaves the old picture as it was.
        if (!(await remote.upload(userId, await files.read(picked.uri)))) return 'failed';
        owner = userId;
        show(userId, await files.keep(userId, picked.uri));
        return 'changed';
      } catch {
        return 'failed';
      }
    },
    async remove(userId) {
      if (!(await remote.remove(userId).catch(() => false))) return false;
      files.remove(userId);
      show(userId, null);
      return true;
    },
    clear() {
      owner = null;
      uri = null;
      loaded.clear();
      try {
        files.clearAll();
      } catch {
        // Left in place; sign-out must never fail on this (ADR-020).
      }
      for (const listener of listeners) listener();
    },
  };
}

// Handed down from _layout.tsx so the header can show the picture without importing the app's wiring.
export const AvatarContext = createContext<AvatarApi | null>(null);
export const useAvatarApi = (): AvatarApi | null => useContext(AvatarContext);

const noSubscribe = () => () => undefined;
const noUri = () => null;

/** The picture's address, or null for initials; re-renders when it changes. */
export const useAvatarUri = (api: AvatarApi | null): string | null =>
  useSyncExternalStore(api ? api.subscribe : noSubscribe, api ? api.getUri : noUri);
