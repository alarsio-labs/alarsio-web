// The More tab: Profile, Settings and Help. The sign-in gate in _layout.tsx has already let the user through.

import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Linking, Platform } from 'react-native';

import { unsentCounts } from '../../auth/app-auth';
import { useSessionUser } from '../../auth/session-user';
import { problemReportUrl } from '../../config/problem-report';
import i18n from '../../i18n';
import { MoreScreen } from '../../screens/MoreScreen';

export default function MoreRoute() {
  const user = useSessionUser();

  const reportProblem = async () => {
    const unsent = user ? await unsentCounts(user.id).catch(() => null) : null;
    const phone = Platform.OS === 'android' ? Platform.constants : null;
    const url = problemReportUrl({
      appVersion: Constants.expoConfig?.version ?? 'unknown',
      build: Constants.nativeBuildVersion ?? undefined,
      androidRelease: phone?.Release,
      model: phone ? `${phone.Brand} ${phone.Model}` : undefined,
      language: i18n.language,
      unsent,
    });
    await Linking.openURL(url).catch(() => undefined);
  };

  return (
    <MoreScreen
      onOpenProfile={() => router.push('/profile')}
      onOpenSettings={() => router.push('/settings')}
      onOpenTutorial={() => router.push('/welcome')}
      onReportProblem={() => void reportProblem()}
    />
  );
}
