import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { router, type Href } from 'expo-router';

import { useAccess } from '../../auth/capture-access-context';
import { useSessionUser } from '../../auth/session-user';
import { readPublicConfig } from '../../config/public-config';
import type { DeviceDb } from '../../db/device-db';
import { openAppDb } from '../../lib/app-db';
import { getSupabase } from '../../lib/supabase';
import { useOwnerToday } from '../../overview/use-owner-today';
import { HomeScreen } from '../../screens/HomeScreen';
import { WebHomeScreen } from '../../screens/WebHomeScreen';
import { devicePhotoFiles, expoPhotoFiles, supabasePhotoStorage } from '../../reports/photo-device';
import { REQUEST_PHOTOS } from '../../materials/request-store';
import { MONEY_PHOTOS } from '../../party/money-photo';
import { WORK_PHOTOS } from '../../subcontract/work-store';
import { TASK_PHOTOS } from '../../tasks/task-store';
import { photosMayGo } from '../../reports/photo-network';
import { runPhotoUploads } from '../../reports/photo-upload';
import { startSyncEngine } from '../../sync/engine';
import { supabaseMirrorSource } from '../../sync/supabase-mirror-source';
import { supabaseTransport } from '../../sync/supabase-transport';

const config = readPublicConfig();

// Module-level, so the reference is stable and the screen's effect runs once
// per mount. _layout.tsx remounts this screen when the signed-in user changes.
const startSync = config.ok
  ? (db: DeviceDb, userId: string) => {
      const supabase = getSupabase(config.config);
      return startSyncEngine(db, supabaseTransport(supabase), {
        userId,
        mirrorSource: supabaseMirrorSource(supabase),
        // Report, bill and request photo files go up after each run, once their metadata is accepted (#81, ADR-088).
        // With "Wi-Fi only" on they wait for Wi-Fi; the next run tries again (ADR-080).
        afterRun: async (database, uid) => {
          if (!(await photosMayGo(AsyncStorage, NetInfo))) return;
          await runPhotoUploads(database, uid, supabasePhotoStorage(supabase), expoPhotoFiles);
          await runPhotoUploads(database, uid, supabasePhotoStorage(supabase, 'money-photos'), devicePhotoFiles('money-photos'), new Date(), MONEY_PHOTOS);
          await runPhotoUploads(database, uid, supabasePhotoStorage(supabase, 'material-request-photos'), devicePhotoFiles('material-request-photos'), new Date(), REQUEST_PHOTOS);
          await runPhotoUploads(database, uid, supabasePhotoStorage(supabase, 'work-entry-photos'), devicePhotoFiles('work-entry-photos'), new Date(), WORK_PHOTOS);
          await runPhotoUploads(database, uid, supabasePhotoStorage(supabase, 'task-photos'), devicePhotoFiles('task-photos'), new Date(), TASK_PHOTOS);
        },
      });
    }
  : undefined;

// Owners and project managers get a read-only Today above the web link; accountants get the link alone (ADR-081).
function WebHome({ kind, userId }: { kind: 'web' | 'none'; userId?: string }) {
  const { today, retry } = useOwnerToday(kind === 'web' ? userId : undefined);
  return <WebHomeScreen kind={kind} today={today} onRetry={retry} />;
}

export default function Index() {
  // The user the layout's sign-in gate let through. With none, nothing syncs.
  const user = useSessionUser();
  const access = useAccess();
  // Owners, project managers and accountants capture nothing on the phone, so no sync starts for them.
  if (access !== 'capture') return <WebHome kind={access} userId={user?.id} />;
  return (
    <HomeScreen
      openDb={openAppDb}
      startSync={startSync}
      userId={user?.id}
      onOpenCheckIn={(siteId) => router.push({ pathname: '/attendance/[siteId]', params: { siteId } })}
      onOpenRegister={(siteId) => router.push({ pathname: '/attendance/register/[siteId]', params: { siteId } })}
      onOpenReport={(siteId) => router.push({ pathname: '/reports/[siteId]', params: { siteId } })}
      onOpenReports={() => router.push('/reports')}
      onOpenMaterials={() => router.push('/materials')}
      onOpenRoute={(route) => router.push(route as Href)}
      config={config}
    />
  );
}
