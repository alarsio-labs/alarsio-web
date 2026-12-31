// A site's store, with no signal needed (ADR-092, #479): give out to a person, take back with a
// condition, and see what is out with whom. Owner: Manish. Every save goes to the outbox first.

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import type { DeviceDb } from '../db/device-db';
import { usePoll } from '../lib/use-poll';
import { usePullRefresh } from '../lib/use-pull-refresh';
import { CONDITIONS, StoreError, storeErrorText, type ReturnCondition } from '../store/store';
import { loadSiteStore, saveIssue, saveReturn, type SiteStore, type StoreItem, type StoreOut } from '../store/store-store';
import { istDate, readModuleOn, readSites, readSiteWorkers, type MirrorSite, type RosterWorker } from '../sync/pull';
import { space } from '../theme';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { EmptyState } from '../ui/EmptyState';
import { Screen } from '../ui/Screen';
import { Loaded } from '../ui/motion';
import { Skeleton } from '../ui/Skeleton';
import { StatusBadge } from '../ui/StatusBadge';
import { Text } from '../ui/Text';
import { TextField } from '../ui/TextField';
import { useTheme } from '../ui/useTheme';
import { DatePickerField, type OpenDatePicker } from './DatePickerField';
import { LoadFailed } from './LoadFailed';
import { ScreenTitle } from './ScreenTitle';

export interface SiteStoreScreenProps {
  openDb: () => Promise<DeviceDb>;
  /** The signed-in user: their movements and their copy of the site only. */
  userId: string;
  siteId: string;
  /** The phone's clock. Tests pass their own. */
  now?: () => Date;
  openDatePicker?: OpenDatePicker;
  /** How often the screen re-reads the outbox. 0 turns it off. */
  pollMs?: number;
}

type Load =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'missing' }
  | { kind: 'ready'; site: MirrorSite; store: SiteStore; workers: RosterWorker[] };

type Form =
  | { kind: 'issue'; item: StoreItem; quantity: string; holderName: string; workerId: string | null; dueOn: string | null }
  | { kind: 'return'; issue: StoreOut; quantity: string };

export function SiteStoreScreen({ openDb, userId, siteId, now = () => new Date(), pollMs = 3000, openDatePicker }: SiteStoreScreenProps) {
  const { t } = useTranslation();
  const { colors, tone } = useTheme();
  const [db, setDb] = useState<DeviceDb | null>(null);
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [form, setForm] = useState<Form | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const busy = useRef(false);
  const today = istDate(now().toISOString());

  useEffect(() => {
    openDb().then(setDb, () => setLoad({ kind: 'failed' }));
  }, [openDb]);

  const refresh = useCallback(async () => {
    if (!db) return;
    try {
      const site = (await readSites(db, userId)).find((s) => s.id === siteId);
      // An add-on: nothing is shown or written while the owner has it off.
      const on = site ? await readModuleOn(db, userId, site.orgId, 'store') : false;
      if (!site || !on) return setLoad({ kind: 'missing' });
      const [store, workers] = await Promise.all([loadSiteStore(db, userId, siteId), readSiteWorkers(db, userId, siteId)]);
      setLoad({ kind: 'ready', site, store, workers });
    } catch {
      setLoad({ kind: 'failed' });
    }
  }, [db, userId, siteId]);

  usePoll(refresh, pollMs, Boolean(db));
  const refreshControl = usePullRefresh(refresh);

  function open(next: Form) {
    setMessage(null);
    setForm(next);
  }

  // One tap at a time: a second tap while the first is still saving would write a second record.
  async function save(write: (database: DeviceDb) => Promise<unknown>) {
    if (busy.current || !db) return;
    busy.current = true;
    try {
      await write(db);
      setMessage(null);
      setForm(null);
      await refresh();
    } catch (error) {
      setMessage(error instanceof StoreError ? storeErrorText(error.code) : t('siteStore.error.generic'));
    } finally {
      busy.current = false;
    }
  }

  const giveOut = (f: Extract<Form, { kind: 'issue' }>) =>
    save((database) =>
      saveIssue(database, userId, siteId, { itemId: f.item.id, quantity: f.quantity, holderName: f.holderName, workerId: f.workerId, dueOn: f.dueOn, occurredOn: today }, now()),
    );
  const takeBack = (f: Extract<Form, { kind: 'return' }>, condition: ReturnCondition) =>
    save((database) => saveReturn(database, userId, siteId, { issueId: f.issue.issueId, quantity: f.quantity, condition, occurredOn: today }, now()));

  const typed = form?.kind === 'issue' ? form.holderName.trim().toLowerCase() : '';
  const matches =
    load.kind === 'ready' && form?.kind === 'issue' && form.workerId === null && typed !== ''
      ? load.workers.filter((w) => w.name.toLowerCase().includes(typed)).slice(0, 5)
      : [];

  return (
    <Screen refreshControl={refreshControl}>
      {load.kind === 'loading' && <Skeleton rows={2} />}
      {load.kind === 'failed' && <LoadFailed message={t('siteStore.loadFailed')} onRetry={() => void refresh()} />}
      {load.kind === 'missing' && <EmptyState title={t('siteStore.missing')} />}

      {load.kind === 'ready' && (
        <Loaded>
          <ScreenTitle screen="site_store" siteName={load.site.name} />

          {form && (
            <Card style={styles.panel}>
              <Text variant="heading" bold>
                {form.kind === 'issue' ? t('siteStore.giveName', { name: form.item.name }) : t('siteStore.takeName', { name: form.issue.itemName })}
              </Text>
              <TextField
                label={t('siteStore.quantity')}
                value={form.quantity}
                onChangeText={(quantity) => setForm({ ...form, quantity })}
                keyboardType="number-pad"
              />
              {form.kind === 'issue' ? (
                <>
                  <TextField
                    label={t('siteStore.holder')}
                    value={form.holderName}
                    onChangeText={(holderName) => setForm({ ...form, holderName, workerId: null })}
                    maxLength={120}
                  />
                  {matches.map((w) => (
                    <Button key={w.workerId} kind="secondary" label={w.name} onPress={() => setForm({ ...form, holderName: w.name, workerId: w.workerId })} />
                  ))}
                  {form.dueOn === null ? (
                    <Button kind="secondary" label={t('siteStore.addDue')} onPress={() => setForm({ ...form, dueOn: today })} />
                  ) : (
                    <>
                      <Text variant="small" bold color={colors.muted}>
                        {t('siteStore.due')}
                      </Text>
                      <DatePickerField value={form.dueOn} max="2099-12-31" onChange={(dueOn) => setForm({ ...form, dueOn })} openPicker={openDatePicker} />
                    </>
                  )}
                  {Number(form.quantity) > form.item.inStock && <StatusBadge tone="wait" label={t('siteStore.warnBelowZero')} />}
                  <Button label={t('siteStore.save')} onPress={() => void giveOut(form)} />
                </>
              ) : (
                CONDITIONS.map((c) => <Button key={c} label={t(`siteStore.condition.${c}`)} onPress={() => void takeBack(form, c)} />)
              )}
              {message && (
                <Text color={tone.attention.text} accessibilityLiveRegion="polite">
                  {message}
                </Text>
              )}
              <Button kind="ghost" label={t('siteStore.cancel')} onPress={() => setForm(null)} />
            </Card>
          )}

          <Text variant="heading" bold accessibilityRole="header">
            {t('siteStore.outTitle')}
          </Text>
          {load.store.out.length === 0 && <EmptyState title={t('siteStore.outEmpty')} />}
          {load.store.out.map((o) => (
            <Card key={o.issueId}>
              <Text bold>{t('siteStore.outLine', { holder: o.holderName, item: o.itemName, count: o.quantity })}</Text>
              <Text variant="small" color={colors.muted}>
                {o.dueOn === null ? t('siteStore.since', { day: o.issuedOn }) : t('siteStore.dueLine', { day: o.dueOn })}
              </Text>
              {o.dueOn !== null && o.dueOn < today && <StatusBadge tone="attention" label={t('siteStore.overdue')} />}
              {o.waiting && <StatusBadge tone="wait" label={t('siteStore.waiting')} />}
              {form === null && (
                <Button
                  kind="secondary"
                  label={t('siteStore.takeBack')}
                  accessibilityLabel={t('siteStore.takeName', { name: o.itemName })}
                  onPress={() => open({ kind: 'return', issue: o, quantity: String(o.quantity) })}
                />
              )}
            </Card>
          ))}

          <Text variant="heading" bold accessibilityRole="header">
            {t('siteStore.itemsTitle')}
          </Text>
          {load.store.items.length === 0 && <EmptyState title={t('siteStore.empty')} hint={t('siteStore.emptyHint')} />}
          {load.store.items.map((item) => (
            <Card key={item.id}>
              <Text variant="heading" bold>
                {item.name}
              </Text>
              <View style={styles.row}>
                <Text bold>{t('siteStore.inStock', { count: item.inStock })}</Text>
                {item.low && <StatusBadge tone="attention" label={t('siteStore.low')} />}
              </View>
              {form === null && (
                <Button
                  kind="secondary"
                  label={t('siteStore.giveOut')}
                  accessibilityLabel={t('siteStore.giveName', { name: item.name })}
                  onPress={() => open({ kind: 'issue', item, quantity: '1', holderName: '', workerId: null, dueOn: null })}
                />
              )}
            </Card>
          ))}
        </Loaded>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  panel: { gap: space.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
