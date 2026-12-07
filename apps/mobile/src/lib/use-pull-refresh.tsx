import { useEffect, useRef, useState } from 'react';
import { RefreshControl } from 'react-native';

import { syncNowSoon } from '../sync/request-sync';

// The pull-down control for a Screen: syncs now, then reads again. It spins until both finish,
// also when one fails, and does nothing after the screen has gone.
export function usePullRefresh(refresh: () => unknown) {
  const [refreshing, setRefreshing] = useState(false);
  const alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await syncNowSoon();
      await refresh();
    } catch {
      // The next read or the notice on the screen says what failed.
    } finally {
      if (alive.current) setRefreshing(false);
    }
  };

  return <RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />;
}
