// The More tab: Profile, Settings and Help. The sign-in gate in _layout.tsx has already let the user through.

import { router } from 'expo-router';

import { MoreScreen } from '../../screens/MoreScreen';

export default function MoreRoute() {
  return (
    <MoreScreen
      onOpenProfile={() => router.push('/profile')}
      onOpenSettings={() => router.push('/settings')}
      onOpenTutorial={() => router.push('/welcome')}
    />
  );
}
