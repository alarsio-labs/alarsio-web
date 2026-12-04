// The saved appearance choice: System, Light or Dark. One value in AsyncStorage; it is not a record and
// never syncs. A store that cannot be read keeps System, so the worst case is the choice resetting.

import { useSyncExternalStore } from 'react';

export type Appearance = 'system' | 'light' | 'dark';

export const APPEARANCE_KEY = 'alarsio.appearance.v1';

/** The part of AsyncStorage this needs; injected so tests need no native module. */
export interface AppearanceStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

const isAppearance = (v: unknown): v is Appearance => v === 'system' || v === 'light' || v === 'dark';

let current: Appearance = 'system';
const listeners = new Set<() => void>();

function set(next: Appearance) {
  if (next === current) return;
  current = next;
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** The current choice; a screen using it redraws when the choice changes. */
export const useAppearance = (): Appearance => useSyncExternalStore(subscribe, () => current);

export async function initAppearance(store: AppearanceStore): Promise<void> {
  try {
    const saved = await store.getItem(APPEARANCE_KEY);
    if (isAppearance(saved)) set(saved);
  } catch {
    // Keep System: the app still works.
  }
}

export async function setAppearance(next: Appearance, store: AppearanceStore): Promise<void> {
  set(next);
  try {
    await store.setItem(APPEARANCE_KEY, next);
  } catch {
    // Not saved: the choice resets on the next start, which is harmless.
  }
}
