// Profile: who is signed in, read-only. Name and phone are not shown or edited: no Identity
// function publishes that yet. Owner: Identity (Ishant).

import type { AppRole } from '@alarsio/types';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, StyleSheet, View } from 'react-native';

import { RESET_PASSWORD_URL } from '../config/support';
import { space } from '../theme';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Screen } from '../ui/Screen';
import { Skeleton } from '../ui/Skeleton';
import { Text } from '../ui/Text';
import { useTheme } from '../ui/useTheme';
import { ScreenTitle } from './ScreenTitle';
import { useSignOutFlow, type SignOutFlowProps } from './use-sign-out-flow';

export interface ProfileScreenProps extends SignOutFlowProps {
  /** The user's roles across every company. Rejects when the read fails, e.g. offline. */
  fetchRoles: (userId: string) => Promise<AppRole[]>;
}

type Roles = AppRole[] | 'loading' | 'failed';

export function ProfileScreen({ user, fetchRoles, unsentCounts, signOut }: ProfileScreenProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const signOutFlow = useSignOutFlow({ user, unsentCounts, signOut });
  const [roles, setRoles] = useState<Roles>('loading');

  useEffect(() => {
    let live = true;
    fetchRoles(user.id).then(
      (found) => live && setRoles([...new Set(found)]),
      () => live && setRoles('failed'),
    );
    return () => {
      live = false;
    };
  }, [fetchRoles, user.id]);

  return (
    <Screen>
      <ScreenTitle screen="profile" />
      <View style={styles.who}>
        <Avatar label={user.email} size={96} />
      </View>

      <Card>
        <Text variant="small" color={colors.muted}>{t('profile.email')}</Text>
        <Text bold>{user.email}</Text>
      </Card>

      {roles === 'loading' ? (
        <Skeleton rows={1} />
      ) : (
        <Card>
          <Text variant="small" color={colors.muted}>{t('profile.roles')}</Text>
          {roles === 'failed' || roles.length === 0 ? (
            <Text color={colors.muted}>{t('profile.rolesOffline')}</Text>
          ) : (
            roles.map((role) => <Text key={role} bold>{t(`roles.${role}`)}</Text>)
          )}
        </Card>
      )}

      <Button
        kind="secondary"
        accessibilityRole="link"
        label={t('profile.resetPassword')}
        onPress={() => void Linking.openURL(RESET_PASSWORD_URL).catch(() => undefined)}
      />
      <Button kind="secondary" label={t('common.signOut')} onPress={() => void signOutFlow.start()} />
      {signOutFlow.dialog}
    </Screen>
  );
}

const styles = StyleSheet.create({
  who: { alignItems: 'center', paddingVertical: space.md },
});
