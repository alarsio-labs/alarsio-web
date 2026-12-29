// A site's vehicles and fuel: mark a vehicle's day, give fuel, buy fuel with its bill (ADR-092, #480).

import { useLocalSearchParams } from 'expo-router';

import { useSessionUser } from '../../auth/session-user';
import { openAppDb } from '../../lib/app-db';
import { devicePhotoFiles, pickAndCompress } from '../../reports/photo-device';
import { SiteVehiclesScreen } from '../../screens/SiteVehiclesScreen';

// A fuel bill is a party bill, so its photo goes to the money-photos bucket.
const photos = { files: devicePhotoFiles('money-photos'), pick: pickAndCompress };

export default function SiteVehiclesRoute() {
  const user = useSessionUser();
  const { siteId } = useLocalSearchParams<{ siteId: string }>();
  if (!user || typeof siteId !== 'string') return null;
  return <SiteVehiclesScreen openDb={openAppDb} userId={user.id} siteId={siteId} photos={photos} />;
}
