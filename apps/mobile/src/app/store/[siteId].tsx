// A site's store: give out and take back tools and machinery (ADR-092, #479).

import { useLocalSearchParams } from 'expo-router';

import { useSessionUser } from '../../auth/session-user';
import { openAppDb } from '../../lib/app-db';
import { SiteStoreScreen } from '../../screens/SiteStoreScreen';

export default function SiteStoreRoute() {
  const user = useSessionUser();
  const { siteId } = useLocalSearchParams<{ siteId: string }>();
  if (!user || typeof siteId !== 'string') return null;
  return <SiteStoreScreen openDb={openAppDb} userId={user.id} siteId={siteId} />;
}
