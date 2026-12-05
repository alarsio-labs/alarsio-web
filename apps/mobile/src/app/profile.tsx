// Profile, opened from the account circle in the header. The sign-in gate in _layout.tsx has already let the user through.

import { avatar, fetchProfileForUser, fetchRolesForUser, saveProfileForUser, signOutKeepingNothingBehind, unsentCounts } from '../auth/app-auth';
import { useSessionUser } from '../auth/session-user';
import { ProfileScreen } from '../screens/ProfileScreen';

export default function ProfileRoute() {
  const user = useSessionUser();
  if (!user) return null;
  return (
    <ProfileScreen
      user={user}
      fetchRoles={fetchRolesForUser}
      avatar={avatar}
      fetchProfile={fetchProfileForUser}
      saveProfile={saveProfileForUser}
      unsentCounts={unsentCounts}
      signOut={signOutKeepingNothingBehind}
    />
  );
}
