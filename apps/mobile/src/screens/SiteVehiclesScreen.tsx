// A site's vehicles and fuel, with no signal needed (ADR-092, #480): the fuel in stock, a vehicle's
// work today, fuel given to it, and fuel bought with its bill photo. Owner: Manish. Every save goes
// to the outbox first.

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet } from 'react-native';

import type { DeviceDb } from '../db/device-db';
import { usePoll } from '../lib/use-poll';
import { usePullRefresh } from '../lib/use-pull-refresh';
import { addMoneyPhoto, listMoneyPhotos, moneyPhotoErrorText, type MoneyPhoto } from '../party/money-photo';
import { PhotoError } from '../reports/photo';
import type { PickResult } from '../reports/photo-device';
import type { PhotoFiles } from '../reports/photo-store';
import { istDate, readModuleOn, readSites, type MirroredVehicle, type MirrorSite } from '../sync/pull';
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
import { loadSiteVehicles, saveFuelIssue, saveFuelPurchase, saveVehicleDay, type SiteVehicles, type YardEntry } from '../vehicles/vehicle-store';
import { VehicleError, vehicleErrorText } from '../vehicles/vehicles';
import { LoadFailed } from './LoadFailed';
import { MoneyPhotos } from './MoneyPhotos';
import { ScreenTitle } from './ScreenTitle';

export interface SiteVehiclesScreenProps {
  openDb: () => Promise<DeviceDb>;
  /** The signed-in user: their records and their copy of the site only. */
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
  | { kind: 'ready'; site: MirrorSite; yard: SiteVehicles; photoList: Record<string, MoneyPhoto[]> };

type Form =
  | { kind: 'day'; vehicle: MirroredVehicle; quantity: string; meter: string; note: string }
  | { kind: 'issue'; vehicle: MirroredVehicle; litres: string; note: string }
  | { kind: 'purchase'; partyId: string; litres: string; amount: string; note: string };

const isRefusedStatus = (s: YardEntry['status']) => s === 'rejected' || s === 'conflict';

export function SiteVehiclesScreen({ openDb, userId, siteId, photos, now = () => new Date(), pollMs = 3000 }: SiteVehiclesScreenProps) {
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
      const on = site ? await readModuleOn(db, userId, site.orgId, 'vehicles') : false;
      if (!site || !on) return setLoad({ kind: 'missing' });
      const [yard, photoList] = await Promise.all([loadSiteVehicles(db, userId, siteId), listMoneyPhotos(db, userId)]);
      setLoad({ kind: 'ready', site, yard, photoList });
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
        error instanceof VehicleError ? vehicleErrorText(error.code) : error instanceof PhotoError ? moneyPhotoErrorText(error) : t('siteVehicles.error.generic'),
      );
    } finally {
      busy.current = false;
    }
  }

  const today = () => istDate(now().toISOString());

  const save = (f: Form) =>
    guarded(async (database) => {
      if (f.kind === 'day') {
        await saveVehicleDay(database, userId, siteId, { vehicleId: f.vehicle.id, quantity: f.quantity, meter: f.meter, note: f.note, workDate: today() }, now());
      } else if (f.kind === 'issue') {
        await saveFuelIssue(database, userId, siteId, { vehicleId: f.vehicle.id, litres: f.litres, note: f.note, entryDate: today() }, now());
      } else {
        await saveFuelPurchase(database, userId, siteId, { partyId: f.partyId, litres: f.litres, amount: f.amount, note: f.note, entryDate: today() }, now());
      }
      setForm(null);
    });

  const addPhotoTo = (purchaseId: string, source: 'camera' | 'library') =>
    guarded(async (database) => {
      if (!photos) return;
      const picked = await photos.pick(source);
      if (picked.kind === 'cancelled') return;
      if (picked.kind === 'denied') return t('dailyReport.photoDenied');
      if (picked.kind === 'failed') return moneyPhotoErrorText(null);
      await addMoneyPhoto(database, userId, siteId, 'fuel', purchaseId, picked.uri, photos.files, now());
      setAdding(null);
    });

  const open = (next: Form | null) => {
    setMessage(null);
    setAdding(null);
    setForm(next);
  };

  const openPhoto = (entryId: string | null) => {
    setMessage(null);
    setAdding(entryId);
  };

  /** What this phone marked today for a vehicle, without what the server refused. */
  const markedToday = (yard: SiteVehicles, vehicleId: string) =>
    yard.entries.reduce((sum, e) => (e.type === 'day' && e.vehicle.id === vehicleId && e.date === today() && !isRefusedStatus(e.status) ? sum + e.quantity : sum), 0);

  const lineOf = (e: YardEntry) => {
    if (e.type === 'purchase') return t('siteVehicles.purchaseLine', { litres: e.litres, name: e.supplier });
    if (e.type === 'issue') return t('siteVehicles.issueLine', { name: e.vehicle.name, litres: e.litres });
    return t(e.vehicle.rateUnit === 'day' ? 'siteVehicles.dayLine_day' : 'siteVehicles.dayLine_hour', { name: e.vehicle.name, quantity: e.quantity });
  };

  const field = (label: string, value: string, onChangeText: (text: string) => void, numeric = true) => (
    <TextField label={label} value={value} onChangeText={onChangeText} keyboardType={numeric ? 'decimal-pad' : 'default'} maxLength={numeric ? 14 : 200} />
  );

  return (
    <Screen refreshControl={refreshControl}>
      {load.kind === 'loading' && <Skeleton rows={2} />}
      {load.kind === 'failed' && <LoadFailed message={t('siteVehicles.loadFailed')} onRetry={() => void refresh()} />}
      {load.kind === 'missing' && <EmptyState title={t('siteVehicles.missing')} />}

      {load.kind === 'ready' && (
        <Loaded>
          <ScreenTitle screen="site_vehicles" siteName={load.site.name} />

          <Card>
            <Text variant="heading" bold>
              {t('siteVehicles.stock', { litres: (load.yard.inCenti - load.yard.outCenti) / 100 })}
            </Text>
            <Text variant="small" color={colors.muted}>
              {t('siteVehicles.inOut', { in: load.yard.inCenti / 100, out: load.yard.outCenti / 100 })}
            </Text>
            {form === null && (
              <Button kind="secondary" label={t('siteVehicles.buy')} onPress={() => open({ kind: 'purchase', partyId: '', litres: '', amount: '', note: '' })} />
            )}
          </Card>

          {form && (
            <Card style={styles.panel}>
              <Text variant="heading" bold>
                {form.kind === 'purchase'
                  ? t('siteVehicles.buy')
                  : t(form.kind === 'day' ? 'siteVehicles.markName' : 'siteVehicles.giveName', { name: form.vehicle.name })}
              </Text>

              {form.kind === 'day' && (
                <>
                  {form.vehicle.rateUnit === 'day' ? (
                    (['1', '0.5'] as const).map((q) => (
                      <Button
                        key={q}
                        kind={form.quantity === q ? 'primary' : 'secondary'}
                        icon={form.quantity === q ? 'ok' : undefined}
                        selected={form.quantity === q}
                        label={t(q === '1' ? 'siteVehicles.fullDay' : 'siteVehicles.halfDay')}
                        onPress={() => setForm({ ...form, quantity: q })}
                      />
                    ))
                  ) : (
                    field(t('siteVehicles.hours'), form.quantity, (quantity) => setForm({ ...form, quantity }))
                  )}
                  {field(t(form.vehicle.meter === 'km' ? 'siteVehicles.meterKm' : 'siteVehicles.meterHour'), form.meter, (meter) => setForm({ ...form, meter }))}
                </>
              )}

              {form.kind === 'purchase' && (
                <>
                  <Text>{t('siteVehicles.buyFrom')}</Text>
                  {load.yard.suppliers.length === 0 && <Text color={colors.muted}>{t('siteVehicles.noSupplier')}</Text>}
                  {load.yard.suppliers.map((s) => (
                    <Button
                      key={s.id}
                      kind={form.partyId === s.id ? 'primary' : 'secondary'}
                      icon={form.partyId === s.id ? 'ok' : undefined}
                      selected={form.partyId === s.id}
                      label={s.name}
                      onPress={() => setForm({ ...form, partyId: s.id })}
                    />
                  ))}
                </>
              )}

              {form.kind !== 'day' && field(t('siteVehicles.litres'), form.litres, (litres) => setForm({ ...form, litres }))}
              {form.kind === 'purchase' && field(t('siteVehicles.amount'), form.amount, (amount) => setForm({ ...form, amount }))}
              {field(t('siteVehicles.note'), form.note, (note) => setForm({ ...form, note }), false)}
              {form.kind === 'issue' && Math.round(Number(form.litres) * 100) > load.yard.inCenti - load.yard.outCenti && (
                <StatusBadge tone="wait" label={t('siteVehicles.warnStock')} />
              )}
              <Button label={t('siteVehicles.save')} onPress={() => void save(form)} />
              {message && (
                <Text color={tone.attention.text} accessibilityLiveRegion="polite">
                  {message}
                </Text>
              )}
              <Button kind="ghost" label={t('siteVehicles.cancel')} onPress={() => open(null)} />
            </Card>
          )}

          {load.yard.vehicles.length === 0 && <EmptyState title={t('siteVehicles.empty')} hint={t('siteVehicles.emptyHint')} />}
          {load.yard.vehicles.map((v) => {
            const marked = markedToday(load.yard, v.id);
            return (
              <Card key={v.id} style={styles.panel}>
                <Text variant="heading" bold>
                  {v.name}
                </Text>
                {v.number && <Text color={colors.muted}>{v.number}</Text>}
                {marked > 0 && <StatusBadge tone="ok" label={t('siteVehicles.today', { quantity: marked })} />}
                {form === null && (
                  <>
                    <Button
                      kind="secondary"
                      label={t('siteVehicles.mark')}
                      accessibilityLabel={t('siteVehicles.markName', { name: v.name })}
                      onPress={() => open({ kind: 'day', vehicle: v, quantity: v.rateUnit === 'day' ? '1' : '', meter: '', note: '' })}
                    />
                    <Button
                      kind="ghost"
                      label={t('siteVehicles.give')}
                      accessibilityLabel={t('siteVehicles.giveName', { name: v.name })}
                      onPress={() => open({ kind: 'issue', vehicle: v, litres: '', note: '' })}
                    />
                  </>
                )}
              </Card>
            );
          })}

          {load.yard.entries.length > 0 && (
            <Text variant="heading" bold accessibilityRole="header">
              {t('siteVehicles.recent')}
            </Text>
          )}
          {load.yard.entries.map((e) => (
            <Card key={e.recordId}>
              <Text bold>{lineOf(e)}</Text>
              <Text variant="small" color={colors.muted}>
                {e.date}
              </Text>
              {(e.status === 'pending' || e.status === 'syncing' || e.status === 'failed') && <StatusBadge tone="wait" label={t('siteVehicles.waiting')} />}
              {isRefusedStatus(e.status) && <StatusBadge tone="attention" label={t('siteVehicles.refused')} />}
              {e.type === 'purchase' && (
                <MoneyPhotos
                  list={load.photoList[e.recordId] ?? []}
                  canAdd={photos !== undefined && form === null && !isRefusedStatus(e.status)}
                  adding={adding === e.recordId}
                  message={message}
                  onOpen={() => openPhoto(e.recordId)}
                  onClose={() => openPhoto(null)}
                  onPick={(source) => void addPhotoTo(e.recordId, source)}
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
});
