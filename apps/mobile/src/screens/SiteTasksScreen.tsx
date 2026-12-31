// A site's tasks: what is overdue, due today, later and done. The person comments, adds a photo or
// marks a task done, with no signal needed (ADR-092, #481). Tasks are made on the web.

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet } from 'react-native';

import type { DeviceDb } from '../db/device-db';
import { usePoll } from '../lib/use-poll';
import { usePullRefresh } from '../lib/use-pull-refresh';
import { moneyPhotoErrorText } from '../party/money-photo';
import { PhotoError } from '../reports/photo';
import type { PickResult } from '../reports/photo-device';
import type { PhotoFiles } from '../reports/photo-store';
import { isRefused, type OutboxStatus } from '../sync/entities';
import { readModuleOn, readSites, type MirrorSite } from '../sync/pull';
import { addTaskPhoto, loadSiteTasks, markTaskDone, saveTaskComment, TASK_PHOTOS, type SiteTask } from '../tasks/task-store';
import { TASK_BUCKETS, TaskError } from '../tasks/tasks';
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
import { ScreenTitle } from './ScreenTitle';

export interface SiteTasksScreenProps {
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

type Load = { kind: 'loading' } | { kind: 'failed' } | { kind: 'missing' } | { kind: 'ready'; site: MirrorSite; tasks: SiteTask[] };

const isWaiting = (s: OutboxStatus | undefined) => s === 'pending' || s === 'syncing' || s === 'failed';

export function SiteTasksScreen({ openDb, userId, siteId, photos, now = () => new Date(), pollMs = 3000 }: SiteTasksScreenProps) {
  const { t } = useTranslation();
  const { colors, tone } = useTheme();
  const [db, setDb] = useState<DeviceDb | null>(null);
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  // At most one task has its comment box or photo choice open.
  const [open, setOpen] = useState<{ taskId: string; kind: 'comment' | 'photo'; text: string } | null>(null);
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
      const on = site ? await readModuleOn(db, userId, site.orgId, 'team_tasks') : false;
      if (!site || !on) return setLoad({ kind: 'missing' });
      setLoad({ kind: 'ready', site, tasks: await loadSiteTasks(db, userId, siteId, now()) });
    } catch {
      setLoad({ kind: 'failed' });
    }
    // `now` is the clock, not a value that changes what is read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
      if (error instanceof PhotoError) setMessage(moneyPhotoErrorText(error));
      else setMessage(t(error instanceof TaskError && error.code === 'comment' ? 'siteTasks.error.comment' : 'siteTasks.error.generic'));
    } finally {
      busy.current = false;
    }
  }

  const show = (next: typeof open) => {
    setMessage(null);
    setOpen(next);
  };

  const addPhoto = (taskId: string, source: 'camera' | 'library') =>
    guarded(async (database) => {
      if (!photos) return;
      const picked = await photos.pick(source);
      if (picked.kind === 'cancelled') return;
      if (picked.kind === 'denied') return t('dailyReport.photoDenied');
      if (picked.kind === 'failed') return moneyPhotoErrorText(null);
      await addTaskPhoto(database, userId, siteId, taskId, picked.uri, photos.files, now());
      setOpen(null);
    });

  const refused = message && (
    <Text color={tone.attention.text} accessibilityLiveRegion="polite">
      {message}
    </Text>
  );

  const card = (task: SiteTask) => (
    <Card key={task.id} style={styles.panel}>
      <Text variant="heading" bold>
        {task.title}
      </Text>
      <Text variant="small" color={colors.muted}>
        {t('siteTasks.due', { date: task.dueOn })}
      </Text>
      {task.bucket === 'overdue' && <StatusBadge tone="attention" label={t('siteTasks.late', { count: task.daysLate })} />}
      {isWaiting(task.doneStatus) && <StatusBadge tone="wait" label={t('siteTasks.waiting')} />}
      {task.doneStatus !== undefined && isRefused(task.doneStatus) && <StatusBadge tone="attention" label={t('siteTasks.refused')} />}
      {task.photoCount > 0 && <Text variant="small">{t('siteTasks.photos', { count: task.photoCount })}</Text>}

      {task.comments.map((c) => (
        <Card key={c.id}>
          <Text variant="small" color={colors.muted}>
            {t(c.mine ? 'siteTasks.you' : 'siteTasks.other')}
          </Text>
          <Text>{c.body}</Text>
          {isWaiting(c.status) && <StatusBadge tone="wait" label={t('siteTasks.waiting')} />}
          {c.status !== undefined && isRefused(c.status) && <StatusBadge tone="attention" label={t('siteTasks.refused')} />}
        </Card>
      ))}

      {open?.taskId === task.id && open.kind === 'comment' && (
        <>
          <TextField label={t('siteTasks.comment')} value={open.text} onChangeText={(text) => setOpen({ ...open, text })} maxLength={1000} multiline />
          <Button
            label={t('siteTasks.save')}
            onPress={() =>
              void guarded(async (database) => {
                await saveTaskComment(database, userId, siteId, task.id, open.text, now());
                setOpen(null);
              })
            }
          />
          {refused}
          <Button kind="ghost" label={t('siteTasks.cancel')} onPress={() => show(null)} />
        </>
      )}

      {open?.taskId === task.id && open.kind === 'photo' && (
        <>
          <Button kind="secondary" label={t('siteTasks.camera')} onPress={() => void addPhoto(task.id, 'camera')} />
          <Button kind="secondary" label={t('siteTasks.library')} onPress={() => void addPhoto(task.id, 'library')} />
          {refused}
          <Button kind="ghost" label={t('siteTasks.cancel')} onPress={() => show(null)} />
        </>
      )}

      {open?.taskId !== task.id && (
        <>
          {task.bucket !== 'done' && (
            <Button
              label={t('siteTasks.done')}
              accessibilityLabel={t('siteTasks.doneName', { name: task.title })}
              onPress={() => void guarded((database) => markTaskDone(database, userId, siteId, task.id, now()))}
            />
          )}
          <Button
            kind="secondary"
            label={t('siteTasks.comment')}
            accessibilityLabel={t('siteTasks.commentName', { name: task.title })}
            onPress={() => show({ taskId: task.id, kind: 'comment', text: '' })}
          />
          {photos && task.photoCount < TASK_PHOTOS.max && (
            <Button
              kind="ghost"
              label={t('siteTasks.photo')}
              accessibilityLabel={t('siteTasks.photoName', { name: task.title })}
              onPress={() => show({ taskId: task.id, kind: 'photo', text: '' })}
            />
          )}
        </>
      )}
    </Card>
  );

  return (
    <Screen refreshControl={refreshControl}>
      {load.kind === 'loading' && <Skeleton rows={2} />}
      {load.kind === 'failed' && <LoadFailed message={t('siteTasks.loadFailed')} onRetry={() => void refresh()} />}
      {load.kind === 'missing' && <EmptyState title={t('siteTasks.missing')} />}

      {load.kind === 'ready' && (
        <Loaded>
          <ScreenTitle screen="site_tasks" siteName={load.site.name} />
          {load.tasks.length === 0 && <EmptyState title={t('siteTasks.empty')} />}
          {!open && refused}
          {TASK_BUCKETS.map((bucket) => {
            const list = load.tasks.filter((task) => task.bucket === bucket);
            if (list.length === 0) return null;
            return [
              <Text key={bucket} variant="heading" bold accessibilityRole="header">
                {t(`siteTasks.${bucket}`)}
              </Text>,
              ...list.map(card),
            ];
          })}
        </Loaded>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  panel: { gap: space.sm },
});
