// Profile, opened from the account circle in the header. The sign-in gate in _layout.tsx has already let the user through.

import { useRouter } from 'expo-router';

import { avatar, fetchProfileForUser, fetchRolesForUser, saveProfileForUser, signOutKeepingNothingBehind, unsentCounts } from '../auth/app-auth';
import { useSessionUser } from '../auth/session-user';
import { ProfileScreen } from '../screens/ProfileScreen';

export default function ProfileRoute() {
  const user = useSessionUser();
  const router = useRouter();
  if (!user) return null;
  return (
    <ProfileScreen
      user={user}
      fetchRoles={fetchRolesForUser}
      avatar={avatar}
      onChangePassword={() => router.push('/change-password')}
      onDeleteAccount={() => router.push('/delete-account')}
      fetchProfile={fetchProfileForUser}
      saveProfile={saveProfileForUser}
      unsentCounts={unsentCounts}
      signOut={signOutKeepingNothingBehind}
    />
  );
}
