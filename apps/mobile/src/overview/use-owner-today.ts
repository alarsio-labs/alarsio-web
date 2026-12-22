import NetInfo from '@react-native-community/netinfo';
import { useEffect, useState } from 'react';

import { readPublicConfig } from '../config/public-config';
import { getSupabase } from '../lib/supabase';
import { fetchOwnerToday, type TodayRow } from './owner-today';

export type OwnerTodayState =
  | { state: 'loading' }
  | { state: 'ready'; rows: TodayRow[] }
  | { state: 'offline' | 'error' };

/** Loads the owner's Today once, and again on retry. `null` when there is no user or the user is neither owner nor project manager. */
export function useOwnerToday(userId: string | undefined): { today: OwnerTodayState | null; retry: () => void } {
  const [config] = useState(readPublicConfig);
  const [answer, setAnswer] = useState<OwnerTodayState | null>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!userId || !config.ok) return;
    let alive = true;
    fetchOwnerToday(getSupabase(config.config), userId)
      .then((rows) => alive && setAnswer(rows ? { state: 'ready', rows } : null))
      .catch(async () => {
        const net = await NetInfo.fetch().catch(() => null);
        if (alive) setAnswer({ state: net?.isConnected === false ? 'offline' : 'error' });
      });
    return () => {
      alive = false;
    };
  }, [userId, config, attempt]);

  const retry = () => {
    setAnswer({ state: 'loading' });
    setAttempt((n) => n + 1);
  };
  return { today: !userId ? null : !config.ok ? { state: 'error' } : answer, retry };
}
