import { router, useLocalSearchParams } from 'expo-router';

import { useSessionUser } from '../../../auth/session-user';
import { openAppDb } from '../../../lib/app-db';
import type { GridKey } from '../../../lib/more-grid';
import { SiteMoreScreen } from '../../../screens/SiteMoreScreen';

const PATHS = {
  cash: '/cash/[siteId]',
  advances: '/advances/[siteId]',
  materials: '/materials/[siteId]',
  materialRequests: '/materials/[siteId]',
  store: '/store/[siteId]',
  subcontract: '/subcontract/[siteId]',
  vehicles: '/vehicles/[siteId]',
  tasks: '/tasks/[siteId]',
  checkIn: '/attendance/[siteId]',
  workerMonths: '/attendance/workers/[siteId]',
} as const satisfies Record<GridKey, string>;

export default function SiteMoreRoute() {
  const user = useSessionUser();
  const { siteId } = useLocalSearchParams<{ siteId: string }>();
  if (!user || typeof siteId !== 'string') return null;
  return (
    <SiteMoreScreen
      openDb={openAppDb}
      userId={user.id}
      siteId={siteId}
      onOpen={(key) => router.push({ pathname: PATHS[key], params: { siteId } })}
    />
  );
}
