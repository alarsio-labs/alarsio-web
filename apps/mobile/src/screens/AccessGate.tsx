// Decides, once the user is signed in, what the app is for them, and hands the
// answer down. Reads the cached answer first, so it never waits on the network
// to open the capture app (ADR-020). The tabs and Home pick the shell from it.

import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View } from 'react-native';

import type { SignedInUser } from '../auth/auth-client';
import { CaptureAccessContext } from '../auth/capture-access-context';
import type { AccessStore, CaptureAccess } from '../auth/role';
import { useCaptureAccess } from '../auth/use-capture-access';
import { useTheme } from '../ui/useTheme';

export interface AccessGateProps {
  user: SignedInUser;
  fetchAccess: (userId: string) => Promise<CaptureAccess>;
  store: AccessStore;
  children: ReactNode;
}

export function AccessGate({ user, fetchAccess, store, children }: AccessGateProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const access = useCaptureAccess(user.id, fetchAccess, store);

  if (access === null) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.ground }}>
        <ActivityIndicator accessibilityLabel={t('common.loading')} />
      </View>
    );
  }
  return <CaptureAccessContext.Provider value={access}>{children}</CaptureAccessContext.Provider>;
}
