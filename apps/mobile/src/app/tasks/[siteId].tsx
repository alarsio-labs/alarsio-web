// A site's tasks: comment, add a photo, mark done (ADR-092, #481).

import { useLocalSearchParams } from 'expo-router';

import { useSessionUser } from '../../auth/session-user';
import { openAppDb } from '../../lib/app-db';
import { devicePhotoFiles, pickAndCompress } from '../../reports/photo-device';
import { SiteTasksScreen } from '../../screens/SiteTasksScreen';

// A task photo: the encrypted copy on the phone, then the task-photos bucket.
const photos = { files: devicePhotoFiles('task-photos'), pick: pickAndCompress };

export default function SiteTasksRoute() {
  const user = useSessionUser();
  const { siteId } = useLocalSearchParams<{ siteId: string }>();
  if (!user || typeof siteId !== 'string') return null;
  return <SiteTasksScreen openDb={openAppDb} userId={user.id} siteId={siteId} photos={photos} />;
}
