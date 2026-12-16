// The sites a supervisor can record materials at. Owner: Materials (Nikhil). Issue #82.

import { router } from 'expo-router';

import { useSessionUser } from '../../auth/session-user';
import { openAppDb } from '../../lib/app-db';
import { MaterialsSitesScreen } from '../../screens/MaterialsSitesScreen';

// Replace, not push: Back from the site must not land on a list that opens it again.
// Outside the component so the reference is stable and the list reads its sites once.
const openOnlySite = (siteId: string) => router.replace({ pathname: '/materials/[siteId]', params: { siteId } });

export default function MaterialsRoute() {
  const user = useSessionUser();
  if (!user) return null;
  return (
    <MaterialsSitesScreen
      openDb={openAppDb}
      userId={user.id}
      onOpenSite={(siteId) => router.push({ pathname: '/materials/[siteId]', params: { siteId } })}
      onOnlySite={openOnlySite}
    />
  );
}
