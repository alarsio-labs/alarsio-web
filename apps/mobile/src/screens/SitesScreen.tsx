// The Sites tab: this user's sites from the offline copy, with a shortcut to each
// site's check-in, register, report and materials. Reads only the user's mirror
// (ADR-023); it writes nothing.

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { DeviceDb } from '../db/device-db';
import { useTextFilter } from '../lib/text-filter';
import { usePullRefresh } from '../lib/use-pull-refresh';
import { readSites, type MirrorSite } from '../sync/pull';
import { Card } from '../ui/Card';
import { EmptyState } from '../ui/EmptyState';
import { ListRow } from '../ui/ListRow';
import { Screen } from '../ui/Screen';
import { SearchField } from '../ui/SearchField';
import { Loaded } from '../ui/motion';
import { Skeleton } from '../ui/Skeleton';
import { Text } from '../ui/Text';
import { useTheme } from '../ui/useTheme';
import { LoadFailed } from './LoadFailed';

export interface SitesScreenProps {
  openDb: () => Promise<DeviceDb>;
  /** The signed-in user. Another user's copy of the sites reads as nothing (ADR-023). */
  userId: string;
  onOpenCheckIn: (siteId: string) => void;
  onOpenRegister: (siteId: string) => void;
  onOpenReport: (siteId: string) => void;
  onOpenMaterials: (siteId: string) => void;
  /** The site's name opens its tabs. */
  onOpenSite: (siteId: string) => void;
}

type Load = { kind: 'loading' } | { kind: 'failed' } | { kind: 'ready'; sites: MirrorSite[] };

const siteFields = (s: MirrorSite) => [s.name, s.address];

export function SitesScreen({ openDb, userId, onOpenCheckIn, onOpenRegister, onOpenReport, onOpenMaterials, onOpenSite }: SitesScreenProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const filter = useTextFilter(load.kind === 'ready' ? load.sites : undefined, siteFields);
  // Bumped by Try again, which reads the sites again.
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    openDb()
      .then((db) => readSites(db, userId, { includePending: true }))
      .then(
        (sites) => {
          if (!cancelled) setLoad({ kind: 'ready', sites });
        },
        // A fixed sentence: the error can name files (ADR-029).
        () => {
          if (!cancelled) setLoad({ kind: 'failed' });
        },
      );
    return () => {
      cancelled = true;
    };
  }, [openDb, userId, attempt]);

  const retry = () => {
    setLoad({ kind: 'loading' });
    setAttempt((n) => n + 1);
  };

  // Pull down: sync now, then read the sites again.
  const refreshControl = usePullRefresh(() => setAttempt((n) => n + 1));

  const actions = (site: MirrorSite) =>
    [
      { key: 'checkIn', onPress: () => onOpenCheckIn(site.id) },
      { key: 'register', onPress: () => onOpenRegister(site.id) },
      { key: 'report', onPress: () => onOpenReport(site.id) },
      { key: 'materials', onPress: () => onOpenMaterials(site.id) },
    ] as const;

  return (
    <Screen refreshControl={refreshControl}>
      {load.kind === 'loading' && <Skeleton />}
      {load.kind === 'failed' && <LoadFailed message={t('sites.failed')} onRetry={retry} />}
      {load.kind === 'ready' && (
        <Loaded>
          {load.sites.length === 0 && <EmptyState title={t('sites.empty')} hint={t('sites.emptyHint')} />}
          <SearchField filter={filter} placeholder={t('common.searchSites')} />
          {filter.shown.map((site) => (
            <Card key={site.id}>
              {site.approvalStatus === 'pending' ? (
                <Text variant="heading" bold accessibilityRole="header">
                  {site.name}
                </Text>
              ) : (
                <ListRow
                  title={site.name}
                  accessibilityLabel={t('sites.open', { site: site.name })}
                  onPress={() => onOpenSite(site.id)}
                />
              )}
              {site.address ? (
                <Text variant="small" color={colors.muted}>
                  {site.address}
                </Text>
              ) : null}
              {site.orgId === null && (
                <Text variant="small" color={colors.actionText}>
                  {t('sites.needsRefresh')}
                </Text>
              )}
              {site.approvalStatus === 'pending' && (
                <Text variant="small" color={colors.actionText}>
                  {t('sites.waitingApproval')}
                </Text>
              )}
              {(site.approvalStatus === 'pending' ? [] : actions(site)).map(({ key, onPress }) => (
                <ListRow
                  key={key}
                  title={t(`sites.${key}`)}
                  accessibilityLabel={t('sites.rowLabel', { site: site.name, action: t(`sites.${key}`) })}
                  onPress={onPress}
                />
              ))}
            </Card>
          ))}
        </Loaded>
      )}
    </Screen>
  );
}
