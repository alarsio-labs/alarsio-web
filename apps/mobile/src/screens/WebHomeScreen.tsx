// The Home tab for owners, project managers and accountants (and for accounts with no company yet):
// the phone is the site capture app; their work is on the web. An owner or project manager also sees a
// read-only "Today across sites" above the link (ADR-081). Owner: Identity.

import { useTranslation } from 'react-i18next';
import { Linking, StyleSheet, View } from 'react-native';

import { WEB_URL } from '../config/support';
import type { ReportState, TodayRow } from '../overview/owner-today';
import type { OwnerTodayState } from '../overview/use-owner-today';
import { space, type Tone } from '../theme';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { EmptyState } from '../ui/EmptyState';
import { ErrorState } from '../ui/ErrorState';
import { Screen } from '../ui/Screen';
import { Loaded } from '../ui/motion';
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
  // The card is read as one, so its label carries the work too.
  const work = row.work.map(
    (i) => `${t('ownerToday.work', { name: i.name, percent: i.percent })}${i.behind ? `, ${t('ownerToday.behind')}` : ''}`,
  );
  const overtime = row.overtimeHours > 0 ? t('ownerToday.overtime', { hours: row.overtimeHours }) : null;
  const label = [row.siteName, t(report.key), ...(overtime ? [overtime] : []), ...work].join('. ');
  return (
    <Card accessible accessibilityLabel={label}>
      <Text bold>{row.siteName}</Text>
      <StatusBadge tone={report.tone} label={t(report.key)} />
      {row.flagged && <StatusBadge tone="attention" label={t('ownerToday.flagged')} />}
      {row.attention > 0 && <Text variant="small">{t('ownerToday.attention', { count: row.attention })}</Text>}
      {overtime && <Text variant="small">{overtime}</Text>}
      {row.work.map((item) => (
        <View key={item.id}>
          <Text variant="small">{t('ownerToday.work', { name: item.name, percent: item.percent })}</Text>
          {item.behind && <StatusBadge tone="attention" label={t('ownerToday.behind')} />}
        </View>
      ))}
    </Card>
  );
}

/** Sites with running work and no report today; left out when no site has running work. */
function DprCard({ rows }: { rows: TodayRow[] }) {
  const { t } = useTranslation();
  const running = rows.filter((r) => r.work.length > 0);
  if (running.length === 0) return null;
  const missing = running.filter((r) => r.report === 'not_filed');
  return (
    <Card accessible>
      <Text bold>{t('ownerToday.dpr', { count: missing.length })}</Text>
      <Text>{missing.length === 0 ? t('ownerToday.dprAllFilled') : missing.map((r) => r.siteName).join(', ')}</Text>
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
      return (
        <Loaded>
          {today.rows.length === 0 ? <EmptyState title={t('ownerToday.empty')} /> : <DprCard rows={today.rows} />}
          {today.rows.map((row) => (
            <SiteCard key={row.siteId} row={row} />
          ))}
        </Loaded>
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
