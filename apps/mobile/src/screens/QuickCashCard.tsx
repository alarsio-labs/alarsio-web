// Log cash spent or an advance from Today in two or three taps: the amount, Save (Advance first
// for an advance). Owner: Offline Sync (Nikhil). It saves through saveEntry and saveAdvance, so it
// works with no signal; the date is today and the note is left for the full screens.

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { AdvanceError, advanceErrorText, advanceStatusText, formatRupees, rupeesFor } from '../advances/advance';
import { loadSiteAdvances, saveAdvance, type SiteAdvance } from '../advances/advance-store';
import { CASH_CATEGORIES, CashError, cashErrorText, isCashIn, type CashCategory } from '../cash/cash';
import { lastCashSiteId, loadSiteCash, saveEntry, type SiteCash } from '../cash/cash-store';
import type { DeviceDb } from '../db/device-db';
import { usePoll } from '../lib/use-poll';
import { istDate, readRosterOn, type RosterWorker, readAmountsHidden } from '../sync/pull';
import { space } from '../theme';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { StatusBadge } from '../ui/StatusBadge';
import { Text } from '../ui/Text';
import { TextField } from '../ui/TextField';
import { useTheme } from '../ui/useTheme';

const SPENT_CATEGORIES = CASH_CATEGORIES.filter((c) => !isCashIn(c));

interface SiteData {
  cash: SiteCash;
  advances: SiteAdvance[];
  roster: RosterWorker[];
  hidden: boolean;
}

export interface QuickCashCardProps {
  db: DeviceDb;
  /** The signed-in user: their entries and their copy of the sites only. */
  userId: string;
  sites: { id: string; name: string }[];
  /** The phone's clock. Tests pass their own. */
  now?: () => Date;
  /** How often the card re-reads the outbox to show a verdict. 0 turns it off. */
  pollMs?: number;
}

export function QuickCashCard({ db, userId, sites, now = () => new Date(), pollMs = 3000 }: QuickCashCardProps) {
  const { t } = useTranslation();
  const { tone } = useTheme();
  // undefined: the last-used site is not read yet. null: there is none.
  const [lastSite, setLastSite] = useState<string | null | undefined>(undefined);
  const [chosenSite, setChosenSite] = useState<string | null>(null);
  const [data, setData] = useState<SiteData | null>(null);
  const [mode, setMode] = useState<'spent' | 'advance'>('spent');
  const [chosenCategory, setChosenCategory] = useState<CashCategory | null>(null);
  const [chosenWorker, setChosenWorker] = useState<string | null>(null);
  const [picking, setPicking] = useState<'site' | 'category' | 'worker' | null>(null);
  const [amount, setAmount] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const busy = useRef(false);

  const site = sites.find((s) => s.id === (chosenSite ?? lastSite)) ?? sites[0];
  const siteId = site?.id;

  useEffect(() => {
    void lastCashSiteId(db, userId).then(setLastSite, () => setLastSite(null));
  }, [db, userId]);

  const refresh = useCallback(async () => {
    if (!siteId) return;
    // A read that fails leaves the card as it was. The full screens report read errors.
    const read = Promise.all([
      loadSiteCash(db, userId, siteId, now()),
      loadSiteAdvances(db, userId, siteId),
      readRosterOn(db, userId, siteId, istDate(now().toISOString())),
      readAmountsHidden(db, userId),
    ]);
    setData(await read.then(([cash, advances, roster, hidden]) => ({ cash, advances, roster, hidden }), () => null));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `now` is a stable clock, not state
  }, [db, userId, siteId]);
  usePoll(refresh, pollMs, lastSite !== undefined && Boolean(siteId));

  if (!site || data === null || lastSite === undefined) return null;

  const lastSpent = data.cash.lines.find((l) => l.source === 'cash' && l.reversesId === null && l.category !== null && !isCashIn(l.category));
  const category = chosenCategory ?? lastSpent?.category ?? 'wages';
  const lastAdvance = data.advances.find((a) => a.reversesId === null);
  const worker =
    data.roster.find((w) => w.workerId === (chosenWorker ?? lastAdvance?.workerId.toLowerCase())) ?? data.roster[0];
  // The amount last used for this type or worker: one tap to repeat it, never filled in unasked.
  // A cancelled entry was a mistake, so it is not offered.
  const previousPaise =
    amount !== ''
      ? undefined
      : mode === 'spent'
        ? data.cash.lines.find((l) => l.source === 'cash' && l.reversesId === null && !l.cancelled && l.category === category)?.amountPaise
        : data.advances.find((a) => a.reversesId === null && !a.cancelled && a.workerId.toLowerCase() === worker?.workerId)?.amountPaise;
  const rupees = rupeesFor(data.hidden);
  // A hidden amount is not offered again: the button would show it.
  const previousText = previousPaise === undefined || data.hidden ? null : formatRupees(previousPaise);
  const latestCash = data.cash.lines.find((l) => l.source === 'cash' && l.reversesId === null);
  const latest = mode === 'spent' ? latestCash : lastAdvance;
  const status = latest ? advanceStatusText(latest.status, latest.reason) : null;
  const latestText = !latest
    ? null
    : mode === 'advance' && lastAdvance
      ? t('siteAdvances.entry', { amount: rupees(lastAdvance.amountPaise), worker: lastAdvance.workerName, date: lastAdvance.paidOn })
      : latestCash
        ? t('siteCash.entry', {
            label: t(`siteCash.categories.${latestCash.category ?? 'other'}`),
            amount: rupees(latestCash.amountPaise),
            date: latestCash.entryDate,
          })
        : null;

  // One tap at a time: a second tap while the first is still saving would write a second record.
  async function save() {
    if (busy.current || !siteId) return;
    busy.current = true;
    try {
      if (mode === 'spent') {
        await saveEntry(db, userId, siteId, { category, amount, note: '' }, now());
      } else {
        if (!worker) throw new AdvanceError('worker_required');
        await saveAdvance(db, userId, siteId, { workerId: worker.workerId, amount, note: '' }, now());
      }
      setAmount('');
      setMessage(null);
      await refresh();
    } catch (error) {
      setMessage(
        error instanceof CashError
          ? cashErrorText(error.code)
          : error instanceof AdvanceError
            ? advanceErrorText(error.code)
            : t('quickCash.error'),
      );
    } finally {
      busy.current = false;
    }
  }

  const pick = (apply: () => void) => () => {
    apply();
    setPicking(null);
  };
  const switchMode = (next: 'spent' | 'advance') => () => {
    setMode(next);
    setPicking(null);
    setMessage(null);
  };

  return (
    <Card style={styles.card}>
      <Text variant="heading" bold accessibilityRole="header">
        {t('quickCash.title', { site: site.name })}
      </Text>
      {sites.length > 1 && picking !== 'site' && (
        <Button kind="ghost" label={t('quickCash.changeSite')} onPress={() => setPicking('site')} />
      )}
      {picking === 'site' &&
        sites.map((s) => (
          <Button
            key={s.id}
            kind={s.id === site.id ? 'primary' : 'secondary'}
            label={s.name}
            onPress={pick(() => {
              setChosenSite(s.id);
              setData(null);
            })}
          />
        ))}
      <View style={styles.modes}>
        <Button
          label={t('quickCash.spent')}
          kind={mode === 'spent' ? 'primary' : 'secondary'}
          icon={mode === 'spent' ? 'ok' : undefined}
          onPress={switchMode('spent')}
          style={styles.mode}
        />
        <Button
          label={t('quickCash.advance')}
          kind={mode === 'advance' ? 'primary' : 'secondary'}
          icon={mode === 'advance' ? 'ok' : undefined}
          onPress={switchMode('advance')}
          style={styles.mode}
        />
      </View>

      {mode === 'spent' && (
        <>
          <Text>{t('quickCash.type', { name: t(`siteCash.categories.${category}`) })}</Text>
          {picking !== 'category' && <Button kind="ghost" label={t('quickCash.changeType')} onPress={() => setPicking('category')} />}
          {picking === 'category' &&
            SPENT_CATEGORIES.map((c) => (
              <Button
                key={c}
                kind={c === category ? 'primary' : 'secondary'}
                label={t(`siteCash.categories.${c}`)}
                onPress={pick(() => setChosenCategory(c))}
              />
            ))}
        </>
      )}
      {mode === 'advance' &&
        (worker ? (
          <>
            <Text>{t('quickCash.worker', { name: worker.name })}</Text>
            {data.roster.length > 1 && picking !== 'worker' && (
              <Button kind="ghost" label={t('quickCash.changeWorker')} onPress={() => setPicking('worker')} />
            )}
            {picking === 'worker' &&
              data.roster.map((w) => (
                <Button
                  key={w.workerId}
                  kind={w.workerId === worker.workerId ? 'primary' : 'secondary'}
                  label={w.name}
                  onPress={pick(() => setChosenWorker(w.workerId))}
                />
              ))}
          </>
        ) : (
          <Text>{t('quickCash.noWorkers')}</Text>
        ))}

      <TextField
        label={t('siteCash.amount')}
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        autoCorrect={false}
      />
      {previousText && (
        <Button
          kind="ghost"
          label={t('quickCash.sameAsLast', { amount: previousText })}
          onPress={() => setAmount(previousText.replace(/[₹,]/g, ''))}
        />
      )}
      {message && (
        <Text color={tone.attention.text} accessibilityLiveRegion="polite">
          {message}
        </Text>
      )}
      <Button label={t('siteCash.save')} onPress={() => void save()} />
      {latestText && status && (
        <View accessibilityLiveRegion="polite">
          <Text variant="small">{latestText}</Text>
          <StatusBadge tone={status.tone} label={status.text} />
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.md },
  modes: { flexDirection: 'row', gap: space.sm },
  mode: { flex: 1 },
});
