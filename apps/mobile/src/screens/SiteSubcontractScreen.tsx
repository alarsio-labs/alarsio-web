// A site's subcontractor work, with no signal needed (ADR-092, #478): the open orders, work done today
// against one, and photos of it. Owner: Manish. Every save goes to the outbox first.

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet } from 'react-native';

import type { DeviceDb } from '../db/device-db';
import { usePoll } from '../lib/use-poll';
import { usePullRefresh } from '../lib/use-pull-refresh';
import { listMoneyPhotos, moneyPhotoErrorText, type MoneyPhoto } from '../party/money-photo';
import { PhotoError } from '../reports/photo';
import type { PickResult } from '../reports/photo-device';
import type { PhotoFiles } from '../reports/photo-store';
import { WorkError, workErrorText } from '../subcontract/work';
import { addWorkPhoto, loadSiteWork, saveWork, WORK_PHOTOS, type SiteWork } from '../subcontract/work-store';
import { istDate, readModuleOn, readSites, type MirroredWorkOrder, type MirrorSite } from '../sync/pull';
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
import { LoadFailed } from './LoadFailed';
import { MoneyPhotos } from './MoneyPhotos';
import { ScreenTitle } from './ScreenTitle';

export interface SiteSubcontractScreenProps {
  openDb: () => Promise<DeviceDb>;
  /** The signed-in user: their entries and their copy of the site only. */
  userId: string;
  siteId: string;
  /** Left out, no photo can be added. */
  photos?: { files: PhotoFiles; pick: (source: 'camera' | 'library') => Promise<PickResult> };
  /** The phone's clock. Tests pass their own. */
  now?: () => Date;
  /** How often the screen re-reads the outbox. 0 turns it off. */
  pollMs?: number;
}

type Load =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'missing' }
  | { kind: 'ready'; site: MirrorSite; work: SiteWork; photoList: Record<string, MoneyPhoto[]> };

type Form = { order: MirroredWorkOrder; quantity: string; note: string };

const shown = (milli: number) => milli / 1000;

export function SiteSubcontractScreen({ openDb, userId, siteId, photos, now = () => new Date(), pollMs = 3000 }: SiteSubcontractScreenProps) {
  const { t } = useTranslation();
  const { colors, tone } = useTheme();
  const [db, setDb] = useState<DeviceDb | null>(null);
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [form, setForm] = useState<Form | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    openDb().then(setDb, () => setLoad({ kind: 'failed' }));
  }, [openDb]);

  const refresh = useCallback(async () => {
    if (!db) return;
    try {
      const site = (await readSites(db, userId)).find((s) => s.id === siteId);
      // An add-on: nothing is shown or written while the owner has it off.
      const on = site ? await readModuleOn(db, userId, site.orgId, 'subcontractors') : false;
      if (!site || !on) return setLoad({ kind: 'missing' });
      const [work, photoList] = await Promise.all([loadSiteWork(db, userId, siteId), listMoneyPhotos(db, userId, WORK_PHOTOS)]);
      setLoad({ kind: 'ready', site, work, photoList });
    } catch {
      setLoad({ kind: 'failed' });
    }
  }, [db, userId, siteId]);

  usePoll(refresh, pollMs, Boolean(db));
  const refreshControl = usePullRefresh(refresh);

  // One tap at a time: a second tap while the first is still saving would write a second record.
  async function guarded(write: (database: DeviceDb) => Promise<string | void>) {
    if (busy.current || !db) return;
    busy.current = true;
    try {
      // A string is a sentence to show: nothing was written.
      const said = await write(db);
      setMessage(said ?? null);
      await refresh();
    } catch (error) {
      setMessage(
        error instanceof WorkError ? workErrorText(error.code) : error instanceof PhotoError ? moneyPhotoErrorText(error) : t('siteSubcontract.error.generic'),
      );
    } finally {
      busy.current = false;
    }
  }

  const save = (f: Form) =>
    guarded(async (database) => {
      await saveWork(database, userId, siteId, { orderId: f.order.id, quantity: f.quantity, note: f.note, entryDate: istDate(now().toISOString()) }, now());
      setForm(null);
    });

  const addPhotoTo = (entryId: string, source: 'camera' | 'library') =>
    guarded(async (database) => {
      if (!photos) return;
      const picked = await photos.pick(source);
      if (picked.kind === 'cancelled') return;
      if (picked.kind === 'denied') return t('dailyReport.photoDenied');
      if (picked.kind === 'failed') return moneyPhotoErrorText(null);
      await addWorkPhoto(database, userId, siteId, entryId, picked.uri, photos.files, now());
      setAdding(null);
    });

  const openPhoto = (entryId: string | null) => {
    setMessage(null);
    setAdding(entryId);
  };

  return (
    <Screen refreshControl={refreshControl}>
      {load.kind === 'loading' && <Skeleton rows={2} />}
      {load.kind === 'failed' && <LoadFailed message={t('siteSubcontract.loadFailed')} onRetry={() => void refresh()} />}
      {load.kind === 'missing' && <EmptyState title={t('siteSubcontract.missing')} />}

      {load.kind === 'ready' && (
        <Loaded>
          <ScreenTitle screen="site_subcontract" siteName={load.site.name} />

          {form && (
            <Card style={styles.panel}>
              <Text variant="heading" bold>
                {t('siteSubcontract.addName', { name: form.order.name })}
              </Text>
              <Text color={colors.muted}>{form.order.workType}</Text>
              <TextField
                label={t('siteSubcontract.quantity', { unit: form.order.unit })}
                value={form.quantity}
                onChangeText={(quantity) => setForm({ ...form, quantity })}
                keyboardType="decimal-pad"
                autoFocus
              />
              <TextField label={t('siteSubcontract.note')} value={form.note} onChangeText={(note) => setForm({ ...form, note })} maxLength={300} />
              {Number(form.quantity) > shown(form.order.quantityMilli - form.order.doneMilli) && <StatusBadge tone="wait" label={t('siteSubcontract.warnOver')} />}
              <Button label={t('siteSubcontract.save')} onPress={() => void save(form)} />
              {message && (
                <Text color={tone.attention.text} accessibilityLiveRegion="polite">
                  {message}
                </Text>
              )}
              <Button kind="ghost" label={t('siteSubcontract.cancel')} onPress={() => setForm(null)} />
            </Card>
          )}

          {load.work.orders.length === 0 && <EmptyState title={t('siteSubcontract.empty')} hint={t('siteSubcontract.emptyHint')} />}
          {load.work.orders.map((o) => (
            <Card key={o.id}>
              <Text variant="heading" bold>
                {o.name}
              </Text>
              <Text>{o.workType}</Text>
              <Text variant="small" color={colors.muted}>
                {t('siteSubcontract.done', { done: shown(o.doneMilli), quantity: shown(o.quantityMilli), unit: o.unit })}
              </Text>
              {o.doneMilli > o.quantityMilli && <StatusBadge tone="attention" label={t('siteSubcontract.over')} />}
              {form === null && (
                <Button
                  kind="secondary"
                  label={t('siteSubcontract.add')}
                  accessibilityLabel={t('siteSubcontract.addName', { name: o.name })}
                  onPress={() => {
                    setMessage(null);
                    setForm({ order: o, quantity: '', note: '' });
                  }}
                />
              )}
            </Card>
          ))}

          {load.work.entries.length > 0 && (
            <Text variant="heading" bold accessibilityRole="header">
              {t('siteSubcontract.recent')}
            </Text>
          )}
          {load.work.entries.map((e) => (
            <Card key={e.recordId}>
              <Text bold>{t('siteSubcontract.entryLine', { name: e.order.name, quantity: e.quantity, unit: e.order.unit, work: e.order.workType })}</Text>
              <Text variant="small" color={colors.muted}>
                {e.entryDate}
              </Text>
              {(e.status === 'pending' || e.status === 'syncing' || e.status === 'failed') && <StatusBadge tone="wait" label={t('siteSubcontract.waiting')} />}
              {(e.status === 'rejected' || e.status === 'conflict') && <StatusBadge tone="attention" label={t('siteSubcontract.refused')} />}
              <MoneyPhotos
                list={load.photoList[e.recordId] ?? []}
                canAdd={photos !== undefined && form === null && e.status !== 'rejected' && e.status !== 'conflict'}
                adding={adding === e.recordId}
                message={message}
                onOpen={() => openPhoto(e.recordId)}
                onClose={() => openPhoto(null)}
                onPick={(source) => void addPhotoTo(e.recordId, source)}
              />
            </Card>
          ))}
        </Loaded>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  panel: { gap: space.sm },
});
