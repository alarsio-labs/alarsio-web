// The header of every signed-in screen: the slate bar, and under it the sync status line.
// Today leaves the sync line out because it shows the full sync panel itself, so it (and the
// owner shell, which syncs nothing) shows the offline banner instead.

import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { useAccess } from '../auth/capture-access-context';
import { useSessionUser } from '../auth/session-user';
import { openAppDb } from '../lib/app-db';
import { SyncBar } from '../sync/SyncBar';
import { OfflineBanner } from '../ui/OfflineBanner';
import { ScreenHeader } from '../ui/ScreenHeader';

export function AppHeader({ title, onBack, showSync = true }: { title: string; onBack?: () => void; showSync?: boolean }) {
  const { t } = useTranslation();
  const user = useSessionUser();
  const access = useAccess();
  return (
    <ScreenHeader
      title={title}
      onBack={onBack}
      below={
        showSync && user ? (
          <SyncBar openDb={openAppDb} userId={user.id} onOpen={() => router.navigate('/')} />
        ) : (
          <OfflineBanner message={t(access === 'capture' ? 'offline.capture' : 'offline.web')} />
        )
      }
    />
  );
}
