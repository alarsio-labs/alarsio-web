// The day register at one site: mark everyone present in one tap, mark or change one worker,
// add overtime in two taps (ADR-090), or propose a correction on an approved day, all with no signal. Owner: Attendance
// (Manish). Issue #79, ADR-048. Every save goes to the outbox first, under the signed-in
// user; the screen reads it back and says "On the server" only once the server accepted it.
// A day the server approved is read-only, learned from the phone's copy of the approved
// days or from a `locked` answer (ADR-049).

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { dayLabel, markParts } from '../attendance/labels';
import { cleanMark, entryStatusText, type EntryStatus, type Mark } from '../attendance/register';
import { errorText } from '../attendance/register-error-text';
import {
  markAllPresent,
  proposeCorrection,
  readRegister,
  saveMark,
  type Register,
  type RegisterRow,
} from '../attendance/register-store';
import type { DeviceDb } from '../db/device-db';
import { useTextFilter } from '../lib/text-filter';
import { istDate, readSites, type MirrorSite, type RosterWorker } from '../sync/pull';
import { minTarget, radius, space } from '../theme';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { tapSaved } from '../ui/haptics';
import { Screen } from '../ui/Screen';
import { SearchField } from '../ui/SearchField';
import { Skeleton } from '../ui/Skeleton';
import { StatusBadge } from '../ui/StatusBadge';
import { Text } from '../ui/Text';
import { TextField } from '../ui/TextField';
import { useTheme } from '../ui/useTheme';
import { LoadFailed } from './LoadFailed';
import { MarkFields } from './MarkFields';
import { ScreenTitle } from './ScreenTitle';
import { usePoll } from '../lib/use-poll';
import { usePullRefresh } from '../lib/use-pull-refresh';

export interface DayRegisterScreenProps {
  openDb: () => Promise<DeviceDb>;
  /** The signed-in user: their entries and their copy of the roster only. */
  userId: string;
  siteId: string;
  /** The phone's clock. Tests pass their own. */
  now?: () => Date;
  /** How often the screen re-reads the outbox to show a verdict. 0 turns it off. */
  pollMs?: number;
}

/** The roster mirror reaches back about a week (ADR-023), so the register does too. */
const DAYS_BACK = 7;

type Load = { kind: 'loading' } | { kind: 'failed' } | { kind: 'missing' } | { kind: 'ready'; site: MirrorSite; register: Register };

type Editing = { workerId: string; correction: boolean };

const SHOW = ['all', 'notMarked', 'present', 'leave'] as const;
type Show = (typeof SHOW)[number];

/** Whether a worker's mark for the day passes the chosen filter. Half day counts as present. */
const passes = (show: Show, status: EntryStatus | null): boolean =>
  show === 'all' ||
  (show === 'notMarked' && status === null) ||
  (show === 'present' && (status === 'present' || status === 'half_day')) ||
  (show === 'leave' && status === 'leave');

// One tap: Present, Half day, Absent. Selected is solid in the status colour; colour is never the only signal (the letter and the label).
const QUICK = [
  { status: 'present', short: 'register.shortPresent', label: 'register.markPresent', tone: 'ok' },
  { status: 'half_day', short: 'register.shortHalf', label: 'register.markHalf', tone: 'wait' },
  { status: 'absent', short: 'register.shortAbsent', label: 'register.markAbsent', tone: 'attention' },
] as const;

// The usual overtime hours, one tap each; any other number is typed under Change.
const OT_CHIPS = [1, 2, 3, 4, 6, 8];

function shiftDay(day: string, by: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + by * 86_400_000).toISOString().slice(0, 10);
}

const describe = (mark: Mark): string => [...markParts(mark), ...(mark.note ? [mark.note] : [])].join(' · ');

/** What the register says about a worker today, whoever said it: a correction, the phone's entry or the approved day. */
const statusOf = (row: RegisterRow): EntryStatus | null =>
  row.correction?.mark.status ?? row.entry?.mark.status ?? row.approved?.status ?? null;

export function DayRegisterScreen({ openDb, userId, siteId, now = () => new Date(), pollMs = 3000 }: DayRegisterScreenProps) {
  const { t } = useTranslation();
  const { colors, tone } = useTheme();
  const today = istDate(now().toISOString());
  const [db, setDb] = useState<DeviceDb | null>(null);
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [date, setDate] = useState(today);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [otFor, setOtFor] = useState<string | null>(null);
  const [gangId, setGangId] = useState<string | null>(null);
  const [show, setShow] = useState<Show>('all');
  const [status, setStatus] = useState<EntryStatus>('present');
  const [overtime, setOvertime] = useState('');
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const alive = useRef(true);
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
      const register = site ? await readRegister(db, userId, siteId, date) : null;
      if (!alive.current) return;
      const read = JSON.stringify([site ?? null, register]);
      if (read === snapshot.current) return;
      snapshot.current = read;
      setLoad(site && register ? { kind: 'ready', site, register } : { kind: 'missing' });
    } catch {
      snapshot.current = '';
      if (alive.current) setLoad({ kind: 'failed' });
    }
  }, [db, userId, siteId, date]);

  // Try again: open the database again if it failed to open, and read the records again.
  const retry = () => {
    snapshot.current = '';
    setAttempt((n) => n + 1);
    void refresh();
  };

  usePoll(refresh, pollMs, Boolean(db));
  const refreshControl = usePullRefresh(refresh);

  // One tap at a time, so a double tap cannot save twice.
  async function once(work: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    try {
      await work();
    } catch (error) {
      if (alive.current) setMessage(errorText(error));
    } finally {
      busy.current = false;
    }
  }

  function closeEditor() {
    setEditing(null);
    setOtFor(null);
    setReason('');
    setMessage(null);
  }

  function openEditor(row: RegisterRow, correction: boolean) {
    const current: Mark | null =
      row.correction?.mark ??
      row.entry?.mark ??
      (row.approved ? { status: row.approved.status, overtimeHours: row.approved.overtimeHours, note: null } : null);
    setStatus(current?.status ?? 'present');
    setOvertime(current && current.overtimeHours > 0 ? String(current.overtimeHours) : '');
    setNote(current?.note ?? '');
    setReason('');
    setMessage(null);
    setOtFor(null);
    setEditing({ workerId: row.worker.workerId, correction });
  }

  const ready = load.kind === 'ready' ? load : null;
  const site = ready?.site ?? null;

  const markAll = () =>
    once(async () => {
      if (!db || !site) return;
      await markAllPresent(db, userId, site, date, now(), gang?.id ?? null);
      tapSaved();
      setMessage(null);
      await refresh();
    });

  // A tap on P, ½ or A keeps the overtime and note already saved, unless the status cannot carry overtime.
  // An overtime chip passes its own hours.
  const quickMark = (row: RegisterRow, next: EntryStatus, overtimeHours?: number) =>
    once(async () => {
      if (!db || !site) return;
      const kept = row.entry?.mark;
      const hours = next === 'absent' ? 0 : overtimeHours ?? kept?.overtimeHours ?? 0;
      const mark = cleanMark({ status: next, overtime: hours > 0 ? String(hours) : '', note: kept?.note ?? '' });
      await saveMark(db, userId, site, date, row.worker.workerId, mark, now());
      tapSaved();
      setOtFor(null);
      setMessage(null);
      await refresh();
    });

  const save = (e: Editing) =>
    once(async () => {
      if (!db || !site) return;
      const mark = cleanMark({ status, overtime, note });
      if (e.correction) await proposeCorrection(db, userId, site, date, e.workerId, mark, reason, now());
      else await saveMark(db, userId, site, date, e.workerId, mark, now());
      closeEditor();
      await refresh();
    });

  const register = ready?.register ?? null;
  const filter = useTextFilter(register?.rows, rowFields);
  // The gangs on this day's roster (ADR-091). A gang that is not on this day falls back to everyone.
  const gangs = new Map(
    (register?.rows ?? []).flatMap(({ worker }) =>
      worker.contractorId ? [[worker.contractorId, worker.contractorName ?? ''] as const] : [],
    ),
  );
  const gang = gangId !== null && gangs.has(gangId) ? { id: gangId, name: gangs.get(gangId) ?? '' } : null;
  const inGang = (r: RegisterRow) => gang === null || r.worker.contractorId === gang.id;
  const unmarked = register ? register.rows.filter((r) => r.entry === null && inGang(r)).length : 0;
  const dayStatus = register?.day ? entryStatusText(register.day.status, register.day.verdictReason) : null;
  const statuses = register ? register.rows.map(statusOf) : [];
  const counters = [
    { label: t('register.countPresent'), count: statuses.filter((s) => s === 'present' || s === 'half_day').length, tone: 'ok' },
    { label: t('register.countAbsent'), count: statuses.filter((s) => s === 'absent' || s === 'leave').length, tone: 'attention' },
    { label: t('register.countLeft'), count: statuses.filter((s) => s === null).length, tone: 'neutral' },
  ] as const;

  return (
    <Screen refreshControl={refreshControl}>
      {load.kind === 'loading' && <Skeleton rows={2} />}
      {load.kind === 'failed' && <LoadFailed message={t('register.readFailed')} onRetry={retry} />}
      {load.kind === 'missing' && <Text>{t('attendance.siteMissing')}</Text>}

      {site && register && (
        <>
          <ScreenTitle screen="day_register" siteName={site.name} />
          <Text bold>{t('register.forDay', { day: date === today ? t('register.today') : dayLabel(date) })}</Text>

          <View style={styles.row}>
            <Button
              label={t('register.earlierDay')}
              kind="secondary"
              style={styles.grow}
              disabled={date <= shiftDay(today, -DAYS_BACK)}
              onPress={() => {
                closeEditor();
                setDate(shiftDay(date, -1));
              }}
            />
            <Button
              label={t('register.laterDay')}
              kind="secondary"
              style={styles.grow}
              disabled={date >= today}
              onPress={() => {
                closeEditor();
                setDate(shiftDay(date, 1));
              }}
            />
          </View>

          <View style={styles.row}>
            {counters.map((c) => (
              <Card key={c.label} accessible accessibilityLabel={`${c.label} ${c.count}`} style={styles.counter}>
                <Text variant="counter" bold color={tone[c.tone].text}>
                  {c.count}
                </Text>
                <Text variant="small" color={colors.muted}>
                  {c.label}
                </Text>
              </Card>
            ))}
          </View>

          {site.orgId === null && <Text color={tone.attention.text}>{t('register.connectToMark')}</Text>}

          {register.locked && (
            <Card style={{ backgroundColor: tone.wait.tint }}>
              <Text>{t('register.locked')}</Text>
            </Card>
          )}
          {dayStatus && dayStatus.tone === 'attention' && (
            <StatusBadge tone="attention" label={t('register.dayStatus', { text: dayStatus.text })} />
          )}

          {message && (
            <Text color={tone.attention.text} accessibilityLiveRegion="polite">
              {message}
            </Text>
          )}

          {gangs.size > 0 && (
            <View style={styles.row}>
              {[[null, t('register.gangAll')] as const, ...gangs].map(([id, name]) => {
                const on = (gang?.id ?? null) === id;
                return (
                  <Pressable
                    key={id ?? 'all'}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    onPress={() => {
                      closeEditor();
                      setGangId(id);
                    }}
                    style={({ pressed }) => [
                      styles.gang,
                      { borderColor: on ? colors.strong : colors.field, backgroundColor: on ? colors.strong : colors.card },
                      pressed && styles.quickPressed,
                    ]}
                  >
                    <Text bold color={on ? colors.onStrong : colors.text}>
                      {name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}

          {!register.locked && site.orgId !== null && unmarked > 0 && !editing && (
            <Button
              label={
                gang ? t('register.markGang', { name: gang.name, count: unmarked }) : t('register.markAll', { count: unmarked })
              }
              onPress={() => void markAll()}
            />
          )}
          {register.rows.length === 0 && <Text>{t('register.noWorkers')}</Text>}

          <View style={styles.row}>
            {SHOW.map((id) => (
              <Pressable
                key={id}
                accessibilityRole="button"
                accessibilityLabel={t('register.showLabel', { name: t(`register.show.${id}`) })}
                accessibilityState={{ selected: show === id }}
                onPress={() => {
                  closeEditor();
                  setShow(id);
                }}
                style={({ pressed }) => [
                  styles.gang,
                  { borderColor: show === id ? colors.strong : colors.field, backgroundColor: show === id ? colors.strong : colors.card },
                  pressed && styles.quickPressed,
                ]}
              >
                <Text bold color={show === id ? colors.onStrong : colors.text}>
                  {t(`register.show.${id}`)}
                </Text>
              </Pressable>
            ))}
          </View>

          <SearchField filter={filter} placeholder={t('register.search')} />

          {filter.shown.filter((r) => inGang(r) && passes(show, statusOf(r))).map((row) => {
            const id = row.worker.workerId;
            const shown = row.correction ? row.correction.mark : row.entry?.mark ?? null;
            const text = row.correction
              ? entryStatusText(row.correction.status, row.correction.verdictReason)
              : row.entry
                ? entryStatusText(row.entry.status, row.entry.verdictReason)
                : null;
            const open = editing?.workerId === id ? editing : null;
            const canMark = !open && !editing && site.orgId !== null && !register.locked;
            // Overtime goes on a worked day; on an unmarked worker a chip also marks them present.
            const worked = !shown || shown.status === 'present' || shown.status === 'half_day';
            const hours = shown?.overtimeHours ?? 0;
            const line = shown
              ? row.correction
                ? t('register.correction', { text: describe(shown) })
                : describe(shown)
              : row.approved
                ? t('register.approved', { text: describe({ ...row.approved, note: null }) })
                : t('register.notMarked');
            return (
              <Card key={id}>
                <Text bold>{row.worker.name}</Text>
                <Text variant="small" color={colors.muted}>{`${row.worker.code} · ${row.worker.trade} · ${row.worker.contractorName ?? t('register.direct')}`}</Text>
                {row.worker.fatherName && (
                  <Text variant="small" color={colors.muted}>
                    {t('register.father', { name: row.worker.fatherName })}
                  </Text>
                )}
                <Text>{line}</Text>
                {text && (
                  <View accessibilityLiveRegion="polite">
                    <StatusBadge tone={text.tone} label={text.text} />
                  </View>
                )}

                {canMark && (
                  <View style={styles.row}>
                    {QUICK.map((q) => {
                      const on = shown?.status === q.status;
                      const color = tone[q.tone].text;
                      return (
                        <Pressable
                          key={q.status}
                          accessibilityRole="button"
                          accessibilityLabel={t(q.label, { name: row.worker.name })}
                          accessibilityState={{ selected: on }}
                          onPress={() => void quickMark(row, q.status)}
                          style={({ pressed }) => [
                            styles.quick,
                            { borderColor: on ? color : colors.field, backgroundColor: on ? color : colors.card },
                            pressed && styles.quickPressed,
                          ]}
                        >
                          <Text bold color={on ? colors.onStrong : colors.text}>
                            {t(q.short)}
                          </Text>
                        </Pressable>
                      );
                    })}
                    {worked && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('register.otLabel', { name: row.worker.name })}
                        accessibilityState={{ expanded: otFor === id, selected: hours > 0 }}
                        onPress={() => setOtFor(otFor === id ? null : id)}
                        style={({ pressed }) => [
                          styles.quick,
                          { borderColor: hours > 0 ? colors.strong : colors.field, backgroundColor: hours > 0 ? colors.strong : colors.card },
                          pressed && styles.quickPressed,
                        ]}
                      >
                        <Text bold color={hours > 0 ? colors.onStrong : colors.text}>
                          {t('register.ot')}
                        </Text>
                      </Pressable>
                    )}
                    <Button
                      label={t('register.change')}
                      accessibilityLabel={t('register.changeLabel', { name: row.worker.name })}
                      kind="secondary"
                      style={styles.change}
                      onPress={() => openEditor(row, false)}
                    />
                  </View>
                )}
                {canMark && worked && otFor === id && (
                  <View style={styles.row}>
                    {(hours > 0 ? [0, ...OT_CHIPS] : OT_CHIPS).map((chip) => (
                      <Pressable
                        key={chip}
                        accessibilityRole="button"
                        accessibilityLabel={
                          chip === 0
                            ? t('register.otNoneLabel', { name: row.worker.name })
                            : t('register.otChipLabel', { name: row.worker.name, hours: chip })
                        }
                        accessibilityState={{ selected: chip > 0 && chip === hours }}
                        onPress={() => void quickMark(row, shown?.status ?? 'present', chip)}
                        style={({ pressed }) => [
                          styles.quick,
                          {
                            borderColor: chip > 0 && chip === hours ? colors.strong : colors.field,
                            backgroundColor: chip > 0 && chip === hours ? colors.strong : colors.card,
                          },
                          pressed && styles.quickPressed,
                        ]}
                      >
                        <Text bold color={chip > 0 && chip === hours ? colors.onStrong : colors.text}>
                          {chip === 0 ? t('register.otNone') : t('register.otChip', { hours: chip })}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                )}
                {!open && !editing && site.orgId !== null && register.locked && (row.entry || row.approved) && (
                  <Button
                    label={t('register.propose')}
                    accessibilityLabel={t('register.proposeLabel', { name: row.worker.name })}
                    kind="secondary"
                    onPress={() => openEditor(row, true)}
                  />
                )}

                {open && (
                  <View style={styles.panel}>
                    <MarkFields
                      status={status}
                      onStatus={setStatus}
                      overtime={overtime}
                      onOvertime={setOvertime}
                      note={note}
                      onNote={setNote}
                    />
                    {open.correction && (
                      <TextField
                        label={t('register.reasonLabel')}
                        placeholder={t('register.reasonPlaceholder')}
                        value={reason}
                        onChangeText={setReason}
                        maxLength={500}
                        multiline
                      />
                    )}
                    <Button label={open.correction ? t('register.propose') : t('fields.save')} onPress={() => void save(open)} />
                    <Button label={t('fields.cancel')} kind="secondary" onPress={closeEditor} />
                  </View>
                )}
              </Card>
            );
          })}
        </>
      )}
    </Screen>
  );
}

const rowFields = (r: { worker: RosterWorker }) => [r.worker.name, r.worker.code, r.worker.trade, r.worker.fatherName];

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  grow: { flex: 1 },
  counter: { flex: 1, alignItems: 'center', gap: 0, padding: space.md },
  quick: {
    flex: 1,
    minWidth: minTarget,
    minHeight: minTarget,
    borderWidth: 1.5,
    borderRadius: radius.button,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickPressed: { opacity: 0.7 },
  gang: {
    minWidth: minTarget,
    minHeight: minTarget,
    paddingHorizontal: space.md,
    borderWidth: 1.5,
    borderRadius: radius.button,
    alignItems: 'center',
    justifyContent: 'center',
  },
  change: { flex: 1.6, minWidth: 72, paddingHorizontal: space.sm },
  panel: { gap: space.md },
});
