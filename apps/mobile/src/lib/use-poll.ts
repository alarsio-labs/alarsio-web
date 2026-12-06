import { useEffect } from 'react';
import { AppState } from 'react-native';

// Reads once, then every `ms` while the app is in the foreground. A phone in a pocket
// reads nothing; coming back reads at once. `enabled` is false until the database is open.
export function usePoll(refresh: () => unknown, ms: number, enabled: boolean) {
  useEffect(() => {
    const first = setTimeout(() => void refresh(), 0);
    let tick: ReturnType<typeof setInterval> | undefined;
    const start = () => {
      if (!tick && enabled && ms > 0) tick = setInterval(() => void refresh(), ms);
    };
    const stop = () => {
      if (tick) clearInterval(tick);
      tick = undefined;
    };
    if (AppState.currentState !== 'background') start();
    // Optional only for test doubles of AppState; the real one always returns a subscription.
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void refresh();
        start();
      } else stop();
    });
    return () => {
      clearTimeout(first);
      stop();
      sub?.remove();
    };
  }, [enabled, refresh, ms]);
}
