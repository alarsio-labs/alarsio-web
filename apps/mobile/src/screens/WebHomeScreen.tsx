// The Home tab for owners, project managers and accountants (and for accounts with no company yet):
// the phone is the site capture app; their work is on the web. An owner or project manager also sees a
// read-only "Today across sites" above the link (ADR-081). Owner: Identity.

import { useTranslation } from 'react-i18next';
import { Linking, StyleSheet } from 'react-native';

import { WEB_URL } from '../config/support';
import type { ReportState, TodayRow } from '../overview/owner-today';
import type { OwnerTodayState } from '../overview/use-owner-today';
import { space, type Tone } from '../theme';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { EmptyState } from '../ui/EmptyState';
import { ErrorState } from '../ui/ErrorState';
import { Screen } from '../ui/Screen';
import { Skeleton } from '../ui/Skeleton';
import { StatusBadge } from '../ui/StatusBadge';
import { Text } from '../ui/Text';

export interface WebHomeScreenProps {
  kind: 'web' | 'none';
  /** The owner's Today. Left out for an accountant and for an account with no company. */
  today?: OwnerTodayState | null;
  onRetry?: () => void;
}

const REPORT = {
  not_filed: { key: 'ownerToday.notFiled', tone: 'attention' },
  waiting: { key: 'ownerToday.waiting', tone: 'wait' },
  sent_back: { key: 'ownerToday.sentBack', tone: 'attention' },
  reviewed: { key: 'ownerToday.reviewed', tone: 'ok' },
} as const satisfies Record<ReportState, { key: string; tone: Tone }>;

function SiteCard({ row }: { row: TodayRow }) {
  const { t } = useTranslation();
  const report = REPORT[row.report];
  return (
    <Card accessible accessibilityLabel={`${row.siteName}. ${t(report.key)}`}>
      <Text bold>{row.siteName}</Text>
      <StatusBadge tone={report.tone} label={t(report.key)} />
      {row.flagged && <StatusBadge tone="attention" label={t('ownerToday.flagged')} />}
      {row.attention > 0 && <Text variant="small">{t('ownerToday.attention', { count: row.attention })}</Text>}
    </Card>
  );
}

function TodayList({ today, onRetry }: { today: OwnerTodayState; onRetry: () => void }) {
  const { t } = useTranslation();
  switch (today.state) {
    case 'loading':
      return <Skeleton rows={3} />;
    case 'offline':
    case 'error':
      return <ErrorState message={t(today.state === 'offline' ? 'ownerToday.offline' : 'ownerToday.error')} onRetry={onRetry} />;
    case 'ready':
      return today.rows.length === 0 ? (
        <EmptyState title={t('ownerToday.empty')} />
      ) : (
        <>
          {today.rows.map((row) => (
            <SiteCard key={row.siteId} row={row} />
          ))}
        </>
      );
  }
}

export function WebHomeScreen({ kind, today, onRetry }: WebHomeScreenProps) {
  const { t } = useTranslation();
  return (
    <Screen>
      {today && (
        <>
          <Text variant="heading" bold accessibilityRole="header" style={styles.title}>
            {t('ownerToday.title')}
          </Text>
          <TodayList today={today} onRetry={onRetry ?? (() => undefined)} />
        </>
      )}
      <Card>
        <Text>{kind === 'web' ? t('useWeb.onWeb') : t('useWeb.noCompany')}</Text>
        {kind === 'web' && (
          <Button
            accessibilityRole="link"
            label={t('useWeb.open')}
            onPress={() => void Linking.openURL(WEB_URL).catch(() => undefined)}
          />
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({ title: { marginBottom: space.xs } });
