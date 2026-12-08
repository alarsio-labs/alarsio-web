// Settings, opened from the More tab. The sign-in gate in _layout.tsx has already let the user through.

import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';

import { isPushOn, setPushOn, signOutKeepingNothingBehind, unsentCounts } from '../auth/app-auth';
import { useSessionUser } from '../auth/session-user';
import { changeAppearance } from '../lib/app-appearance';
import { changeLanguage } from '../lib/app-language';
import { isWifiOnly, setWifiOnly } from '../reports/photo-network';
import { SettingsScreen } from '../screens/SettingsScreen';

// The EAS build raises the number itself, so the app config has none; the native build number is the real one.
const buildNumber = Constants.nativeBuildVersion ?? Constants.expoConfig?.android?.versionCode?.toString();

const photos = { isWifiOnly: () => isWifiOnly(AsyncStorage), setWifiOnly: (on: boolean) => setWifiOnly(AsyncStorage, on) };

export default function SettingsRoute() {
  const user = useSessionUser();
  if (!user) return null;
  return (
    <SettingsScreen
      user={user}
      appVersion={Constants.expoConfig?.version ?? 'unknown'}
      buildNumber={buildNumber}
      unsentCounts={unsentCounts}
      signOut={signOutKeepingNothingBehind}
      onChangeLanguage={changeLanguage}
      onChangeAppearance={changeAppearance}
      push={{ isOn: isPushOn, setOn: setPushOn }}
      photos={photos}
    />
  );
}
