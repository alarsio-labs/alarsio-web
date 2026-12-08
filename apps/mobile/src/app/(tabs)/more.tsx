// The More tab: Profile, Settings and Help. The sign-in gate in _layout.tsx has already let the user through.

import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Platform } from 'react-native';

import { unsentCounts } from '../../auth/app-auth';
import { useSessionUser } from '../../auth/session-user';
import { fetchLatestVersion, isNewerVersion } from '../../config/app-update';
import { problemReportUrl } from '../../config/problem-report';
import { DOWNLOAD_URL, DOWNLOAD_URL_HI } from '../../config/support';
import i18n from '../../i18n';
import { MoreScreen } from '../../screens/MoreScreen';

export default function MoreRoute() {
  const user = useSessionUser();
  const appVersion = Constants.expoConfig?.version ?? 'unknown';
  const [latest, setLatest] = useState<string | null>(null);

  // One small public request when More opens; with no signal it just stays quiet (ADR-079).
  useEffect(() => {
    let alive = true;
    void fetchLatestVersion().then((v) => alive && setLatest(v));
    return () => {
      alive = false;
    };
  }, []);

  const reportProblem = async () => {
    const unsent = user ? await unsentCounts(user.id).catch(() => null) : null;
    const phone = Platform.OS === 'android' ? Platform.constants : null;
    const url = problemReportUrl({
      appVersion,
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
      update={
        latest && isNewerVersion(latest, appVersion)
          ? { version: latest, onOpen: () => void Linking.openURL(i18n.language === 'hi' ? DOWNLOAD_URL_HI : DOWNLOAD_URL).catch(() => undefined) }
          : undefined
      }
    />
  );
}
