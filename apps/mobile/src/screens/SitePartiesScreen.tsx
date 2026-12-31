// The parties of a site: suppliers the business owes, what is owed to each, and their bills, with no
// signal needed. Owner: Offline Sync (Nikhil). ADR-085. Every save goes to the outbox first, under
// the signed-in user. The list joins this user's saved records with what the pull mirror holds;
// "On the server" appears only once the server has accepted a record (ADR-009). A saved bill or
// request of this phone takes up to three photos (ADR-088).

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet } from 'react-native';

import { NOTE_MAX, advanceStatusText, rupeesFor } from '../advances/advance';
import type { DeviceDb } from '../db/device-db';
import { addMoneyPhoto, listMoneyPhotos, moneyPhotoErrorText, type MoneyPhoto, type PhotoKind } from '../party/money-photo';
import { PARTY_NAME_MAX, PartyError, isRefused, partyErrorText, type RequestLine } from '../party/party';
import { loadSiteParties, reverseBill, saveBill, saveParty, saveRequest, type SiteParties } from '../party/party-store';
import { PhotoError } from '../reports/photo';
import type { PickResult } from '../reports/photo-device';
import type { PhotoFiles } from '../reports/photo-store';
import { istDate, readSites, type MirrorSite, readAmountsHidden } from '../sync/pull';
import { space } from '../theme';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { EmptyState } from '../ui/EmptyState';
import { LeaveGuard } from '../ui/LeaveGuard';
import { FadeIn, Loaded, useNewRows } from '../ui/motion';
import { Screen } from '../ui/Screen';
import { Skeleton } from '../ui/Skeleton';
import { StatusBadge } from '../ui/StatusBadge';
import { SummaryCard } from '../ui/SummaryCard';
import { Text } from '../ui/Text';
import { TextField } from '../ui/TextField';
import { useTheme } from '../ui/useTheme';
import { DatePickerField, type OpenDatePicker } from './DatePickerField';
import { LoadFailed } from './LoadFailed';
import { MoneyPhotos } from './MoneyPhotos';
import { ScreenTitle } from './ScreenTitle';
import { usePoll } from '../lib/use-poll';
import { usePullRefresh } from '../lib/use-pull-refresh';

export interface SitePartiesScreenProps {
  openDb: () => Promise<DeviceDb>;
  /** The signed-in user: their records and their copy of the site only. */
  userId: string;
  siteId: string;
  /** The phone's clock. Tests pass their own. */
  now?: () => Date;
  /** Opens the date picker. Tests pass a fake; the default is the phone's own picker. */
  openDatePicker?: OpenDatePicker;
  /** How often the screen re-reads the outbox to show a verdict. 0 turns it off. */
  pollMs?: number;
  /** The camera, gallery and phone storage. Without them the cards have no photo buttons. */
  photos?: {
    files: PhotoFiles;
    pick: (source: 'camera' | 'library') => Promise<PickResult>;
  };
}

type Load =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'missing' }
  | { kind: 'ready'; site: MirrorSite; data: SiteParties; photoList: Record<string, MoneyPhoto[]>; hidden: boolean };

type Form =
  | { kind: 'party'; name: string }
  | { kind: 'bill'; partyId: string; amount: string; note: string; entryDate: string }
  | { kind: 'request'; partyId: string; amount: string; note: string };

export function SitePartiesScreen({ openDb, userId, siteId, now = () => new Date(), pollMs = 3000, openDatePicker, photos }: SitePartiesScreenProps) {
  const { t } = useTranslation();
  const { colors, tone } = useTheme();
  const [db, setDb] = useState<DeviceDb | null>(null);
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [form, setForm] = useState<Form | null>(null);
  // The bill whose cancellation is waiting for a second tap.
  const [confirming, setConfirming] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  // The card whose camera and gallery choice is open.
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
      const data = site ? await loadSiteParties(db, userId, siteId) : null;
      const photoList = await listMoneyPhotos(db, userId);
      const hidden = await readAmountsHidden(db, userId);
      if (!alive.current) return;
      const read = JSON.stringify([site ?? null, data, photoList, hidden]);
      if (read === snapshot.current) return;
      snapshot.current = read;
      setLoad(site && data ? { kind: 'ready', site, data, photoList, hidden } : { kind: 'missing' });
    } catch {
      snapshot.current = '';
      if (alive.current) setLoad({ kind: 'failed' });
    }
  }, [db, userId, siteId]);

  const retry = () => {
    snapshot.current = '';
    setAttempt((n) => n + 1);
    void refresh();
  };

  usePoll(refresh, pollMs, Boolean(db));
  const refreshControl = usePullRefresh(refresh);

  // A fixed sentence per failure, never the error's own text (it can name files).
  const errorText = (error: unknown) => {
    if (error instanceof PhotoError) return moneyPhotoErrorText(error);
    return error instanceof PartyError ? partyErrorText(error.code) : t('siteParties.error.generic');
  };

  // One tap at a time: a second tap while the first is still saving would write a second record.
  // What the work returns is shown as a message.
  async function guarded(work: () => Promise<string | void>) {
    if (busy.current || !db) return;
    busy.current = true;
    try {
      const note = await work();
      if (!alive.current) return;
      setMessage(note ?? null);
      await refresh();
    } catch (error) {
      if (alive.current) setMessage(errorText(error));
    } finally {
      busy.current = false;
    }
  }

  const ready = load.kind === 'ready' ? load : null;
  // A party the server refused is shown with its reason, but a bill cannot be added to it.
  const usable = ready?.data.parties.filter((p) => !isRefused(p.status)) ?? [];
  const today = istDate(now().toISOString());

  const openBill = () => {
    setMessage(null);
    setConfirming(null);
    setAdding(null);
    // With one party there is nothing to choose.
    const only = usable.length === 1 ? usable[0] : undefined;
    setForm({ kind: 'bill', partyId: only?.id ?? '', amount: '', note: '', entryDate: today });
  };

  const openRequest = (partyId: string) => {
    setMessage(null);
    setConfirming(null);
    setAdding(null);
    setForm({ kind: 'request', partyId, amount: '', note: '' });
  };

  const openParty = () => {
    setMessage(null);
    setConfirming(null);
    setAdding(null);
    setForm({ kind: 'party', name: '' });
  };

  const close = () => {
    setMessage(null);
    setForm(null);
  };

  const save = () =>
    guarded(async () => {
      if (!form || !db) return;
      if (form.kind === 'party') {
        const partyId = await saveParty(db, userId, siteId, form.name, now());
        // A new party is usually followed by its first bill.
        if (alive.current) setForm({ kind: 'bill', partyId, amount: '', note: '', entryDate: today });
      } else if (form.kind === 'bill') {
        await saveBill(db, userId, siteId, form, now());
        if (alive.current) setForm(null);
      } else {
        await saveRequest(db, userId, siteId, form, now());
        if (alive.current) setForm(null);
      }
    });

  const cancel = (recordId: string) =>
    guarded(async () => {
      if (!db) return;
      await reverseBill(db, userId, siteId, recordId, now());
      if (alive.current) setConfirming(null);
    });

  const openPhoto = (recordId: string | null) => {
    setMessage(null);
    setAdding(recordId);
  };

  const addPhotoTo = (kind: PhotoKind, recordId: string, source: 'camera' | 'library') =>
    guarded(async () => {
      if (!db || !photos) return;
      const picked = await photos.pick(source);
      if (picked.kind === 'cancelled') return;
      if (picked.kind === 'denied') return t('dailyReport.photoDenied');
      if (picked.kind === 'failed') return moneyPhotoErrorText(null);
      await addMoneyPhoto(db, userId, siteId, kind, recordId, picked.uri, photos.files, now());
      if (alive.current) setAdding(null);
    });

  const photosOf = (kind: PhotoKind, recordId: string, canAdd: boolean) => (
    <MoneyPhotos
      list={ready?.photoList[recordId] ?? []}
      canAdd={canAdd && photos !== undefined && form === null}
      adding={adding === recordId}
      message={message}
      onOpen={() => openPhoto(recordId)}
      onClose={() => openPhoto(null)}
      onPick={(source) => void addPhotoTo(kind, recordId, source)}
    />
  );

  const patch = (change: Partial<Form>) => setForm((f) => (f ? ({ ...f, ...change } as Form) : f));

  const nameOf = (partyId: string) => ready?.data.parties.find((p) => p.id === partyId)?.name ?? t('siteParties.unknownParty');
  const refused = new Set(ready?.data.parties.filter((p) => isRefused(p.status)).map((p) => p.id));
  const isNew = useNewRows(ready?.data.lines.map((l) => l.recordId));
  const hidden = ready?.hidden ?? false;
  const rupees = rupeesFor(hidden);
  const dirty = form !== null && (form.kind === 'party' ? form.name !== '' : form.amount !== '' || form.note !== '');
  const owedTo = (partyId: string) => ready?.data.parties.find((p) => p.id === partyId)?.balance.owedPaise ?? 0;

  // Sending comes first; once the server holds the request, the office's answer is what matters.
  const requestBadge = (r: RequestLine) => {
    if (r.status !== 'synced') return advanceStatusText(r.status, r.reason);
    switch (r.decision) {
      case 'paid':
        return { tone: 'ok' as const, text: t('siteParties.requestPaid') };
      case 'declined':
        return { tone: 'attention' as const, text: t('siteParties.requestDeclined', { reason: r.declineReason ?? '' }) };
      case 'undone':
        return { tone: 'wait' as const, text: t('siteParties.requestUndone') };
      default:
        return { tone: 'wait' as const, text: t('siteParties.requestPending') };
    }
  };

  return (
    <Screen
      floating={
        ready && form === null ? (
          <Button
            label={t(usable.length > 0 ? 'siteParties.addBill' : 'siteParties.addParty')}
            onPress={usable.length > 0 ? openBill : openParty}
          />
        ) : undefined
      }
      refreshControl={refreshControl}
      footer={
        form && (
          <>
            {message && (
              <Text color={tone.attention.text} accessibilityLiveRegion="polite">
                {message}
              </Text>
            )}
            <Button label={t('siteParties.save')} onPress={() => void save()} />
          </>
        )
      }
    >
      {load.kind === 'loading' && <Skeleton rows={2} />}
      {load.kind === 'failed' && <LoadFailed message={t('siteParties.loadFailed')} onRetry={retry} />}
      {load.kind === 'missing' && <EmptyState title={t('siteParties.missing')} />}

      {ready && (
        <Loaded>
          <ScreenTitle screen="site_parties" siteName={ready.site.name} />
          <Text variant="title" bold accessibilityRole="header">
            {ready.site.name}
          </Text>
          <Text variant="small" color={colors.muted}>
            {t('siteParties.scopeNote')}
          </Text>
          {ready.data.waiting > 0 && <StatusBadge tone="wait" label={t('siteParties.waiting', { count: ready.data.waiting })} />}

          <SummaryCard
            label={t('siteParties.total')}
            value={rupees(ready.data.parties.reduce((sum, p) => (isRefused(p.status) ? sum : sum + Math.max(p.balance.owedPaise, 0)), 0))}
          />

          {form === null && (
            <>
              {usable.length > 0 && <Button kind="secondary" label={t('siteParties.addParty')} onPress={openParty} />}
            </>
          )}

          {form?.kind === 'party' && (
            <FadeIn>
              <Card style={styles.panel}>
                <Text variant="heading" bold>
                  {t('siteParties.addParty')}
                </Text>
                <TextField
                  label={t('siteParties.partyName')}
                  value={form.name}
                  onChangeText={(name) => patch({ name })}
                  maxLength={PARTY_NAME_MAX}
                  autoCorrect={false}
                />
                <Button kind="secondary" label={t('siteParties.cancel')} onPress={close} />
              </Card>
            </FadeIn>
          )}

          {form?.kind === 'bill' && (
            <FadeIn>
              <Card style={styles.panel}>
                <Text variant="heading" bold>
                  {t('siteParties.addBill')}
                </Text>
                <Text variant="small" bold color={colors.muted}>
                  {t('siteParties.party')}
                </Text>
                {usable.map((party) => (
                  <Button
                    key={party.id}
                    label={party.name}
                    kind={form.partyId === party.id ? 'primary' : 'secondary'}
                    icon={form.partyId === party.id ? 'ok' : undefined}
                    selected={form.partyId === party.id}
                    onPress={() => patch({ partyId: party.id })}
                  />
                ))}
                <TextField
                  label={t('siteParties.amount')}
                  value={form.amount}
                  onChangeText={(amount) => patch({ amount })}
                  keyboardType="decimal-pad"
                  autoCorrect={false}
                />
                <TextField
                  label={t('siteParties.noteOptional')}
                  value={form.note}
                  onChangeText={(note) => patch({ note })}
                  maxLength={NOTE_MAX}
                  multiline
                />
                <Text variant="small" bold color={colors.muted}>
                  {t('siteParties.date')}
                </Text>
                <DatePickerField value={form.entryDate} max={today} onChange={(entryDate) => patch({ entryDate })} openPicker={openDatePicker} />
                <Button kind="secondary" label={t('siteParties.cancel')} onPress={close} />
              </Card>
            </FadeIn>
          )}

          {form?.kind === 'request' && (
            <FadeIn>
              <Card style={styles.panel}>
                <Text variant="heading" bold>
                  {t('siteParties.askFor', { name: nameOf(form.partyId) })}
                </Text>
                {!hidden && (
                  <Text variant="small" color={colors.muted}>
                    {t('siteParties.requestHint', { amount: rupees(owedTo(form.partyId)) })}
                  </Text>
                )}
                <TextField
                  label={t('siteParties.amount')}
                  value={form.amount}
                  onChangeText={(amount) => patch({ amount })}
                  keyboardType="decimal-pad"
                  autoCorrect={false}
                />
                <TextField
                  label={t('siteParties.noteOptional')}
                  value={form.note}
                  onChangeText={(note) => patch({ note })}
                  maxLength={NOTE_MAX}
                  multiline
                />
                <Button kind="secondary" label={t('siteParties.cancel')} onPress={close} />
              </Card>
            </FadeIn>
          )}

          {ready.data.parties.length === 0 && form === null && <EmptyState title={t('siteParties.empty')} />}
          {ready.data.parties.length > 0 && (
            <Text variant="heading" bold accessibilityRole="header" style={styles.heading}>
              {t('siteParties.parties')}
            </Text>
          )}
          {ready.data.parties.map(({ id, name, balance, status, reason }) => {
            const sync = advanceStatusText(status, reason);
            return (
              <Card key={id}>
                {hidden ? (
                  <>
                    <Text bold>{name}</Text>
                    <Text variant="small" color={colors.muted}>
                      {t('money.hidden')}
                    </Text>
                  </>
                ) : (
                  <>
                    <Text bold>
                      {balance.owedPaise >= 0
                        ? t('siteParties.owed', { name, amount: rupees(balance.owedPaise) })
                        : t('siteParties.paidAhead', { name, amount: rupees(-balance.owedPaise) })}
                    </Text>
                    <Text variant="small" color={colors.muted}>
                      {t('siteParties.summary', { billed: rupees(balance.billedPaise), paid: rupees(balance.paidPaise) })}
                    </Text>
                  </>
                )}
                {status !== 'synced' && <StatusBadge tone={sync.tone} label={sync.text} />}
                {form === null && (hidden || balance.owedPaise > 0) && !isRefused(status) && (
                  <Button kind="secondary" label={t('siteParties.askPayment')} onPress={() => openRequest(id)} />
                )}
              </Card>
            );
          })}

          {ready.data.requests.length > 0 && (
            <Text variant="heading" bold accessibilityRole="header" style={styles.heading}>
              {t('siteParties.requests')}
            </Text>
          )}
          {ready.data.requests.map((request) => {
            const badge = requestBadge(request);
            return (
              <Card key={request.recordId}>
                <Text bold>{t('siteParties.request', { party: nameOf(request.partyId), amount: rupees(request.amountPaise) })}</Text>
                {request.note !== null && (
                  <Text variant="small" color={colors.muted}>
                    {t('siteParties.entryNote', { note: request.note })}
                  </Text>
                )}
                <StatusBadge tone={badge.tone} label={badge.text} />
                {request.status !== 'synced' && refused.has(request.partyId) && (
                  <Text color={tone.attention.text}>{t('siteParties.partyRefused')}</Text>
                )}
                {photosOf('request', request.recordId, request.canAddPhoto)}
              </Card>
            );
          })}

          {ready.data.lines.length > 0 && (
            <Text variant="heading" bold accessibilityRole="header" style={styles.heading}>
              {t('siteParties.recent')}
            </Text>
          )}
          {/* A message about a cancellation shows here, since no form is open. */}
          {form === null && adding === null && message && (
            <Text color={tone.attention.text} accessibilityLiveRegion="polite">
              {message}
            </Text>
          )}
          {ready.data.lines.map((line) => {
            const status = advanceStatusText(line.status, line.reason);
            const amount = rupees(line.amountPaise);
            return (
              <FadeIn key={line.recordId} skip={!isNew(line.recordId)}>
                <Card>
                  <Text bold>{t('siteParties.entry', { party: nameOf(line.partyId), amount, date: line.entryDate })}</Text>
                  {line.kind === 'payment' && (
                    <Text variant="small" color={colors.muted}>
                      {t('siteParties.payment')}
                    </Text>
                  )}
                  {line.reversesId !== null && (
                    <Text variant="small" color={colors.muted}>
                      {t('siteParties.cancellation', { amount })}
                    </Text>
                  )}
                  {line.note !== null && (
                    <Text variant="small" color={colors.muted}>
                      {t('siteParties.entryNote', { note: line.note })}
                    </Text>
                  )}
                  <StatusBadge tone={status.tone} label={status.text} />
                  {/* The server never gets this party, so the bill would wait for ever. */}
                  {line.status !== 'synced' && refused.has(line.partyId) && (
                    <Text color={tone.attention.text}>{t('siteParties.partyRefused')}</Text>
                  )}
                  {line.cancelled && <StatusBadge tone="wait" label={t('siteParties.cancelled')} />}
                  {photosOf('bill', line.recordId, line.canAddPhoto)}
                  {line.canCancel && confirming !== line.recordId && (
                    <Button kind="secondary" label={t('siteParties.cancelBill')} onPress={() => { openPhoto(null); setConfirming(line.recordId); }} />
                  )}
                  {line.canCancel && confirming === line.recordId && (
                    <>
                      <Text>{t('siteParties.confirmCancel', { amount })}</Text>
                      <Button label={t('siteParties.confirmYes')} onPress={() => void cancel(line.recordId)} />
                      <Button kind="secondary" label={t('siteParties.keep')} onPress={() => setConfirming(null)} />
                    </>
                  )}
                </Card>
              </FadeIn>
            );
          })}
        </Loaded>
      )}
      <LeaveGuard dirty={dirty} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  panel: { gap: space.md },
  heading: { marginTop: space.sm },
});
