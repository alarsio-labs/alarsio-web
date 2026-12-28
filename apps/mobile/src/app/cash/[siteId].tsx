// The site cash book. Owner: Offline Sync (Nikhil). Issue #258.

import { router, useLocalSearchParams } from 'expo-router';

import { useSessionUser } from '../../auth/session-user';
import { openAppDb } from '../../lib/app-db';
import { devicePhotoFiles, pickAndCompress } from '../../reports/photo-device';
import { SiteCashScreen } from '../../screens/SiteCashScreen';

const photos = { files: devicePhotoFiles('money-photos'), pick: pickAndCompress };

export default function SiteCashRoute() {
  const user = useSessionUser();
  const { siteId } = useLocalSearchParams<{ siteId: string }>();
  // No user, no screen: never one that falls back to every user's records (ADR-020).
  if (!user || typeof siteId !== 'string') return null;
  return (
    <SiteCashScreen
      openDb={openAppDb}
      userId={user.id}
      siteId={siteId}
      photos={photos}
      onOpenParties={() => router.push({ pathname: '/parties/[siteId]', params: { siteId } })}
    />
  );
}
