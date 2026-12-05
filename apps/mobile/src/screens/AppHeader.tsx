// The header of every signed-in screen: the slate bar, and under it the sync status line.
// Today leaves the sync line out because it shows the full sync panel itself, so it (and the
// owner shell, which syncs nothing) shows the offline banner instead.

import { router } from 'expo-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable } from 'react-native';

import { useAvatarApi, useAvatarUri } from '../auth/avatar';
import { useAccess } from '../auth/capture-access-context';
import { useSessionUser } from '../auth/session-user';
import { openAppDb } from '../lib/app-db';
import { SyncBar } from '../sync/SyncBar';
import { Avatar } from '../ui/Avatar';
import { OfflineBanner } from '../ui/OfflineBanner';
import { ScreenHeader } from '../ui/ScreenHeader';

export function AppHeader({ title, onBack, showSync = true }: { title: string; onBack?: () => void; showSync?: boolean }) {
  const { t } = useTranslation();
  const user = useSessionUser();
  const access = useAccess();
  const avatar = useAvatarApi();
  const picture = useAvatarUri(avatar);
  const userId = user?.id;
  useEffect(() => {
    if (userId) void avatar?.load(userId);
  }, [avatar, userId]);
  return (
    <ScreenHeader
      title={title}
      onBack={onBack}
      // The tab screens show the account circle; a detail screen has the back arrow instead. The circle opens Profile.
      right={
        user && !onBack ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('header.account')}
            hitSlop={4}
            onPress={() => router.push('/profile')}
            style={{ minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}
          >
            <Avatar label={user.email} size={36} uri={picture} />
          </Pressable>
        ) : undefined
      }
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
