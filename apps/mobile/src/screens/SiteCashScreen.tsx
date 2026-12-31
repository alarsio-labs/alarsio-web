// The site cash book: money in and out of the site's cash box, with no signal needed. Owner:
// Offline Sync (Nikhil). Issue #258, ADR-058. Every save goes to the outbox first, under the
// signed-in user. The list joins this user's saved entries, the entries the pull mirror holds and
// the advances paid here (read-only cash out). The box is worked out from those lines for this
// month; "On the server" appears only once the server has accepted a record (ADR-009).

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet } from 'react-native';

import { NOTE_MAX, advanceStatusText, rupeesFor } from '../advances/advance';
import { CASH_CATEGORIES, CashError, cashErrorText, expenseAmount, type CashLine } from '../cash/cash';
import { loadSiteCash, reverseEntry, saveEntry, type SiteCash } from '../cash/cash-store';
import { DEFAULT_HEADS, headText } from '../cash/expense';
import type { DeviceDb } from '../db/device-db';
import { addMoneyPhoto, listMoneyPhotos, moneyPhotoErrorText, type MoneyPhoto } from '../party/money-photo';
import { PhotoError } from '../reports/photo';
import type { PickResult } from '../reports/photo-device';
import type { PhotoFiles } from '../reports/photo-store';
import { istDate, readAmountsHidden, readExpenseHeads, readModuleOn, readSites, type MirrorSite } from '../sync/pull';
import { space } from '../theme';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { EmptyState } from '../ui/EmptyState';
import { LeaveGuard } from '../ui/LeaveGuard';
import { FadeIn, Loaded, useNewRows } from '../ui/motion';
import { Screen } from '../ui/Screen';
import { Skeleton } from '../ui/Skeleton';
import { StatusBadge } from '../ui/StatusBadge';
import { Text } from '../ui/Text';
import { TextField } from '../ui/TextField';
import { useTheme } from '../ui/useTheme';
import { DatePickerField, type OpenDatePicker } from './DatePickerField';
import { LoadFailed } from './LoadFailed';
import { MoneyPhotos } from './MoneyPhotos';
import { ScreenTitle } from './ScreenTitle';
import { usePoll } from '../lib/use-poll';
import { usePullRefresh } from '../lib/use-pull-refresh';

export interface SiteCashScreenProps {
  openDb: () => Promise<DeviceDb>;
  /** The signed-in user: their cash entries and their copy of the site only. */
  userId: string;
  siteId: string;
  /** The phone's clock. Tests pass their own. */
  now?: () => Date;
  /** Opens the date picker. Tests pass a fake; the default is the phone's own picker. */
  openDatePicker?: OpenDatePicker;
  /** How often the screen re-reads the outbox to show a verdict. 0 turns it off. */
  pollMs?: number;
  /** Opens the site's parties and their bills (ADR-085). */
  onOpenParties?: () => void;
  /** The camera, gallery and phone storage. Without them an expense has no photo button. */
  photos?: {
    files: PhotoFiles;
    pick: (source: 'camera' | 'library') => Promise<PickResult>;
  };
}

type Load =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'missing' }
  | {
      kind: 'ready';
      site: MirrorSite;
      cash: SiteCash;
      hidden: boolean;
      /** The add-on is on: "Other" asks for a head. */
      expensesOn: boolean;
      customHeads: string[];
      photoList: Record<string, MoneyPhoto[]>;
    };

interface Form {
  category: string;
  amount: string;
  note: string;
  entryDate: string;
  head: string;
  quantity: string;
  rate: string;
}

/** Quantity × rate as typed so far, or null until both can be read. */
function total(quantity: string, rate: string): number | null {
  try {
    return expenseAmount(quantity, rate).paise;
  } catch {
    return null;
  }
}

export function SiteCashScreen({ openDb, userId, siteId, now = () => new Date(), pollMs = 3000, openDatePicker, onOpenParties, photos }: SiteCashScreenProps) {
  const { t } = useTranslation();
  const { colors, tone } = useTheme();
  const [db, setDb] = useState<DeviceDb | null>(null);
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [form, setForm] = useState<Form | null>(null);
  // The entry whose cancellation is waiting for a second tap.
  const [confirming, setConfirming] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  // The expense whose camera and gallery choice is open.
  const [adding, setAdding] = useState<string | null>(null);
  const alive = useRef(true);
  // The last thing read, so a poll that finds nothing new changes nothing on screen.
  const snapshot = useRef('');
  const busy = useRef(false);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // Bumped by Try again: opens the database again if that is what failed.
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    openDb().then(
      (opened) => {
        if (alive.current) setDb(opened);
      },
      () => {
        if (alive.current) setLoad({ kind: 'failed' });
      },
    );
  }, [openDb, attempt]);

  const refresh = useCallback(async () => {
    if (!db) return;
    try {
      const site = (await readSites(db, userId)).find((s) => s.id === siteId);
      const cash = site ? await loadSiteCash(db, userId, siteId, now()) : null;
      const hidden = await readAmountsHidden(db, userId);
      const expensesOn = site ? await readModuleOn(db, userId, site.orgId, 'other_expenses') : false;
      const customHeads = site ? await readExpenseHeads(db, userId, site.orgId) : [];
      const photoList = await listMoneyPhotos(db, userId);
      if (!alive.current) return;
      const read = JSON.stringify([site ?? null, cash, hidden, expensesOn, customHeads, photoList]);
      if (read === snapshot.current) return;
      snapshot.current = read;
      setLoad(site && cash ? { kind: 'ready', site, cash, hidden, expensesOn, customHeads, photoList } : { kind: 'missing' });
    } catch {
      snapshot.current = '';
      if (alive.current) setLoad({ kind: 'failed' });
    }
    // `now` is read on each call; a new function on every render must not restart the poll.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, userId, siteId]);

  const retry = () => {
    snapshot.current = '';
    setAttempt((n) => n + 1);
    void refresh();
  };

  usePoll(refresh, pollMs, Boolean(db));
  const refreshControl = usePullRefresh(refresh);

  // A fixed sentence per failure, never the error's own text (it can name files).
  const errorText = (error: unknown) =>
    error instanceof CashError
      ? cashErrorText(error.code)
      : error instanceof PhotoError
        ? moneyPhotoErrorText(error)
        : t('siteCash.error.generic');

  // One tap at a time: a second tap while the first is still saving would write a second record.
  async function guarded(work: () => Promise<string | void>) {
    if (busy.current || !db) return;
    busy.current = true;
    try {
      // A string is a sentence to show: the work itself did nothing.
      const said = await work();
      if (!alive.current) return;
      setMessage(said ?? null);
      await refresh();
    } catch (error) {
      if (alive.current) setMessage(errorText(error));
    } finally {
      busy.current = false;
    }
  }

  const open = () => {
    setMessage(null);
    setConfirming(null);
    setAdding(null);
    setForm({ category: '', amount: '', note: '', entryDate: istDate(now().toISOString()), head: '', quantity: '', rate: '' });
  };

  const close = () => {
    setMessage(null);
    setForm(null);
  };

  const save = () =>
    guarded(async () => {
      if (!form || !db) return;
      await saveEntry(db, userId, siteId, form, now());
      if (alive.current) setForm(null);
    });

  const cancel = (recordId: string) =>
    guarded(async () => {
      if (!db) return;
      await reverseEntry(db, userId, siteId, recordId, now());
      if (alive.current) setConfirming(null);
    });

  const openPhoto = (recordId: string | null) => {
    setMessage(null);
    setAdding(recordId);
  };

  const addPhotoTo = (recordId: string, source: 'camera' | 'library') =>
    guarded(async () => {
      if (!db || !photos) return;
      const picked = await photos.pick(source);
      if (picked.kind === 'cancelled') return;
      if (picked.kind === 'denied') return t('dailyReport.photoDenied');
      if (picked.kind === 'failed') return moneyPhotoErrorText(null);
      await addMoneyPhoto(db, userId, siteId, 'expense', recordId, picked.uri, photos.files, now());
      if (alive.current) setAdding(null);
    });

  const patch = (change: Partial<Form>) => setForm((f) => (f ? { ...f, ...change } : f));

  const label = (line: CashLine) =>
    line.category === null
      ? t('siteCash.advance', { worker: line.workerName })
      : line.head
        ? headText(line.head)
        : t(`siteCash.categories.${line.category}`);

  const ready = load.kind === 'ready' ? load : null;
  const balance = ready?.cash.balance;
  const rupees = rupeesFor(ready?.hidden ?? false);
  const isNew = useNewRows(ready?.cash.lines.map((l) => l.recordId));

  return (
    <Screen
      floating={ready && form === null ? <Button label={t('siteCash.record')} onPress={open} /> : undefined}
      refreshControl={refreshControl}
      footer={
        form && (
          <>
            {message && (
              <Text color={tone.attention.text} accessibilityLiveRegion="polite">
                {message}
              </Text>
            )}
            <Button label={t('siteCash.save')} onPress={() => void save()} />
          </>
        )
      }
    >
      {load.kind === 'loading' && <Skeleton rows={2} />}
      {load.kind === 'failed' && <LoadFailed message={t('siteCash.loadFailed')} onRetry={retry} />}
      {load.kind === 'missing' && <EmptyState title={t('siteCash.missing')} />}

      {ready && balance && (
        <Loaded>
          <ScreenTitle screen="site_cash" siteName={ready.site.name} />
          <Text variant="title" bold accessibilityRole="header">
            {ready.site.name}
          </Text>
          <Text variant="small" color={colors.muted}>
            {t('siteCash.scopeNote')}
          </Text>

          <Card style={styles.panel}>
            {ready.hidden ? (
              <Text bold>{t('money.hidden')}</Text>
            ) : (
              <>
              <Text variant="small" color={colors.muted}>
                {t('siteCash.summary', {
                  in: rupees(balance.inPaise),
                  out: rupees(balance.outPaise),
                  advances: rupees(balance.advancesPaise),
                })}
              </Text>
              {balance.boxPaise >= 0 ? (
                <Text variant="heading" bold>
                  {t('siteCash.box', { amount: rupees(balance.boxPaise) })}
                </Text>
              ) : (
                <Text variant="heading" bold color={tone.attention.text}>
                  {t('siteCash.boxBelow', { amount: rupees(-balance.boxPaise) })}
                </Text>
              )}
              </>
            )}
            {ready.cash.waiting > 0 && <StatusBadge tone="wait" label={t('siteCash.waiting', { count: ready.cash.waiting })} />}
          </Card>

          {form === null && onOpenParties && <Button kind="secondary" label={t('siteCash.openParties')} onPress={onOpenParties} />}

          {form && (
            <FadeIn>
              <Card style={styles.panel}>
                <Text variant="heading" bold>
                  {t('siteCash.record')}
                </Text>
                <Text variant="small" bold color={colors.muted}>
                  {t('siteCash.category')}
                </Text>
                {CASH_CATEGORIES.map((category) => (
                  <Button
                    key={category}
                    label={t(`siteCash.categories.${category}`)}
                    kind={form.category === category ? 'primary' : 'secondary'}
                    icon={form.category === category ? 'ok' : undefined}
                    onPress={() => patch({ category, head: '', quantity: '', rate: '' })}
                  />
                ))}
                {form.category === 'other' && ready.expensesOn && (
                  <>
                    <Text variant="small" bold color={colors.muted}>
                      {t('siteCash.head')}
                    </Text>
                    {[...DEFAULT_HEADS, ...ready.customHeads].map((head) => (
                      <Button
                        key={head}
                        label={headText(head)}
                        kind={form.head === head ? 'primary' : 'secondary'}
                        icon={form.head === head ? 'ok' : undefined}
                        onPress={() => patch(form.head === head ? { head: '', quantity: '', rate: '' } : { head })}
                      />
                    ))}
                  </>
                )}
                {form.head !== '' && (
                  <>
                    <TextField
                      label={t('siteCash.quantityOptional')}
                      value={form.quantity}
                      onChangeText={(quantity) => patch({ quantity })}
                      keyboardType="decimal-pad"
                      autoCorrect={false}
                    />
                    <TextField
                      label={t('siteCash.rateOptional')}
                      value={form.rate}
                      onChangeText={(rate) => patch({ rate })}
                      keyboardType="decimal-pad"
                      autoCorrect={false}
                    />
                  </>
                )}
                {form.quantity === '' && form.rate === '' ? (
                  <TextField
                    label={t('siteCash.amount')}
                    value={form.amount}
                    onChangeText={(amount) => patch({ amount })}
                    keyboardType="decimal-pad"
                    autoCorrect={false}
                  />
                ) : (
                  total(form.quantity, form.rate) !== null && (
                    <Text bold>{t('siteCash.total', { amount: rupeesFor(false)(total(form.quantity, form.rate)!) })}</Text>
                  )
                )}
                <TextField
                  label={t('siteCash.noteOptional')}
                  value={form.note}
                  onChangeText={(note) => patch({ note })}
                  maxLength={NOTE_MAX}
                  multiline
                />
                <Text variant="small" bold color={colors.muted}>
                  {t('siteCash.date')}
                </Text>
                <DatePickerField
                  value={form.entryDate}
                  max={istDate(now().toISOString())}
                  onChange={(entryDate) => patch({ entryDate })}
                  openPicker={openDatePicker}
                />
                <Button kind="secondary" label={t('siteCash.cancel')} onPress={close} />
              </Card>
            </FadeIn>
          )}

          {ready.cash.lines.length === 0 && form === null && <EmptyState title={t('siteCash.empty')} />}
          {ready.cash.lines.length > 0 && (
            <Text variant="heading" bold accessibilityRole="header" style={styles.heading}>
              {t('siteCash.recent')}
            </Text>
          )}
          {/* A message about a cancellation shows here, since no form is open. */}
          {form === null && adding === null && message && (
            <Text color={tone.attention.text} accessibilityLiveRegion="polite">
              {message}
            </Text>
          )}
          {ready.cash.lines.map((line) => {
            const status = advanceStatusText(line.status, line.reason);
            const amount = rupees(line.amountPaise);
            return (
              <FadeIn key={line.recordId} skip={!isNew(line.recordId)}>
                <Card>
                  <Text bold>{t('siteCash.entry', { label: label(line), amount, date: line.entryDate })}</Text>
                  {line.quantity !== undefined && line.ratePaise !== undefined && (
                    <Text variant="small" color={colors.muted}>
                      {t('siteCash.each', { quantity: line.quantity, rate: rupees(line.ratePaise) })}
                    </Text>
                  )}
                  {line.source === 'advance' && (
                    <Text variant="small" color={colors.muted}>
                      {t('siteCash.advanceHint')}
                    </Text>
                  )}
                  {line.office && (
                    <Text variant="small" color={colors.muted}>
                      {t('siteCash.officeHint')}
                    </Text>
                  )}
                  {line.paidRequest && !line.office && (
                    <Text variant="small" color={colors.muted}>
                      {t('siteCash.requestHint')}
                    </Text>
                  )}
                  {line.reversesId !== null && (
                    <Text variant="small" color={colors.muted}>
                      {t('siteCash.cancellation', { amount })}
                    </Text>
                  )}
                  {line.note !== null && (
                    <Text variant="small" color={colors.muted}>
                      {t('siteCash.entryNote', { note: line.note })}
                    </Text>
                  )}
                  <StatusBadge tone={status.tone} label={status.text} />
                  {line.cancelled && <StatusBadge tone="wait" label={t('siteCash.cancelled')} />}
                  {line.head !== undefined && (
                    <MoneyPhotos
                      list={ready.photoList[line.recordId] ?? []}
                      canAdd={line.canAddPhoto === true && photos !== undefined && form === null}
                      adding={adding === line.recordId}
                      message={message}
                      onOpen={() => openPhoto(line.recordId)}
                      onClose={() => openPhoto(null)}
                      onPick={(source) => void addPhotoTo(line.recordId, source)}
                    />
                  )}
                  {line.canCancel && confirming !== line.recordId && (
                    <Button kind="secondary" label={t('siteCash.cancelEntry')} onPress={() => setConfirming(line.recordId)} />
                  )}
                  {line.canCancel && confirming === line.recordId && (
                    <>
                      <Text>{t('siteCash.confirmCancel', { amount })}</Text>
                      <Button label={t('siteCash.confirmYes')} onPress={() => void cancel(line.recordId)} />
                      <Button kind="secondary" label={t('siteCash.keep')} onPress={() => setConfirming(null)} />
                    </>
                  )}
                </Card>
              </FadeIn>
            );
          })}
        </Loaded>
      )}
      <LeaveGuard dirty={!!form && (form.category !== '' || form.amount !== '' || form.note !== '' || form.quantity !== '' || form.rate !== '')} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  panel: { gap: space.md },
  heading: { marginTop: space.sm },
});
