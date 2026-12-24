// The parties of a site and their bills. Owner: Offline Sync (Nikhil). ADR-085.

import { useLocalSearchParams } from 'expo-router';

import { useSessionUser } from '../../auth/session-user';
import { openAppDb } from '../../lib/app-db';
import { devicePhotoFiles, pickAndCompress } from '../../reports/photo-device';
import { SitePartiesScreen } from '../../screens/SitePartiesScreen';

// Module-level, so the reference is stable across renders (the screen's effect depends on it).
const photos = { files: devicePhotoFiles('money-photos'), pick: pickAndCompress };

export default function SitePartiesRoute() {
  const user = useSessionUser();
  const { siteId } = useLocalSearchParams<{ siteId: string }>();
  // No user, no screen: never one that falls back to every user's records (ADR-020).
  if (!user || typeof siteId !== 'string') return null;
  return <SitePartiesScreen openDb={openAppDb} userId={user.id} siteId={siteId} photos={photos} />;
}
