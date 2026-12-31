// The sites a supervisor can record materials at, from the offline copy on the phone.
// Owner: Materials (Nikhil). Issue #82. Reads only this user's mirror.

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { DeviceDb } from '../db/device-db';
import { useTextFilter } from '../lib/text-filter';
import { usePullRefresh } from '../lib/use-pull-refresh';
import { readSites, type MirrorSite } from '../sync/pull';
import { EmptyState } from '../ui/EmptyState';
import { ListRow } from '../ui/ListRow';
import { Screen } from '../ui/Screen';
import { SearchField } from '../ui/SearchField';
import { Loaded } from '../ui/motion';
import { Skeleton } from '../ui/Skeleton';
import { LoadFailed } from './LoadFailed';
import { ScreenTitle } from './ScreenTitle';

export interface MaterialsSitesScreenProps {
  openDb: () => Promise<DeviceDb>;
  /** The signed-in user. Another user's copy of the sites reads as nothing (ADR-023). */
  userId: string;
  onOpenSite: (siteId: string) => void;
  /** Called instead of showing the list when the user has exactly one site: no choice to make. */
  onOnlySite?: (siteId: string) => void;
}

type Load = { kind: 'loading' } | { kind: 'failed' } | { kind: 'ready'; sites: MirrorSite[] };

const siteFields = (s: MirrorSite) => [s.name, s.address];

export function MaterialsSitesScreen({ openDb, userId, onOpenSite, onOnlySite }: MaterialsSitesScreenProps) {
  const { t } = useTranslation();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const filter = useTextFilter(load.kind === 'ready' ? load.sites : undefined, siteFields);
  // Bumped by Try again, which reads the sites again.
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    openDb()
      .then((db) => readSites(db, userId))
      .then(
        (sites) => {
          if (cancelled) return;
          setLoad({ kind: 'ready', sites });
          if (sites.length === 1 && onOnlySite) onOnlySite(sites[0]!.id);
        },
        // A fixed sentence: the error can name files (ADR-029).
        () => {
          if (!cancelled) setLoad({ kind: 'failed' });
        },
      );
    return () => {
      cancelled = true;
    };
  }, [openDb, userId, attempt, onOnlySite]);

  const retry = () => {
    setLoad({ kind: 'loading' });
    setAttempt((n) => n + 1);
  };

  // Pull down: sync now, then read the sites again.
  const refreshControl = usePullRefresh(() => setAttempt((n) => n + 1));

  return (
    <Screen refreshControl={refreshControl}>
      <ScreenTitle screen="materials_sites" />
      {load.kind === 'loading' && <Skeleton />}
      {load.kind === 'failed' && <LoadFailed message={t('materialsSites.loadFailed')} onRetry={retry} />}
      {load.kind === 'ready' && (
        <Loaded>
          {load.sites.length === 0 && (
            <EmptyState title={t('materialsSites.empty')} hint={t('materialsSites.emptyHint')} />
          )}
          <SearchField filter={filter} placeholder={t('common.searchSites')} />
          {filter.shown.map((site) => (
            <ListRow key={site.id} title={site.name} hint={site.address} onPress={() => onOpenSite(site.id)} />
          ))}
        </Loaded>
      )}
    </Screen>
  );
}
