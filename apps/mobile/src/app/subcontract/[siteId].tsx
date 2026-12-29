// Subcontractor work at one site: record what was done, with a photo (ADR-092, #478).

import { useLocalSearchParams } from 'expo-router';

import { useSessionUser } from '../../auth/session-user';
import { openAppDb } from '../../lib/app-db';
import { devicePhotoFiles, pickAndCompress } from '../../reports/photo-device';
import { SiteSubcontractScreen } from '../../screens/SiteSubcontractScreen';

// A work photo: the encrypted copy on the phone, then the work-entry-photos bucket.
const photos = { files: devicePhotoFiles('work-entry-photos'), pick: pickAndCompress };

export default function SiteSubcontractRoute() {
  const user = useSessionUser();
  const { siteId } = useLocalSearchParams<{ siteId: string }>();
  if (!user || typeof siteId !== 'string') return null;
  return <SiteSubcontractScreen openDb={openAppDb} userId={user.id} siteId={siteId} photos={photos} />;
}
