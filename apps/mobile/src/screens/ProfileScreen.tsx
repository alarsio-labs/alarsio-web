// Profile: who is signed in. The person edits their own name and phone here (ADR-068); the email
// and role are read-only. Owner: Identity (Manish).

import type { AppRole } from '@alarsio/types';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { useAvatarUri, type AvatarApi } from '../auth/avatar';
import type { Profile } from '../auth/profile';
import { space } from '../theme';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Screen } from '../ui/Screen';
import { OfflineBanner, useOnline, type NetSource } from '../ui/OfflineBanner';
import { Loaded } from '../ui/motion';
import { Skeleton } from '../ui/Skeleton';
import { Text } from '../ui/Text';
import { useToast } from '../ui/Toast';
import { useTheme } from '../ui/useTheme';
import { ProfileEditForm } from './ProfileEditForm';
import { ScreenTitle } from './ScreenTitle';
import { UseWebNotice } from './UseWebNotice';
import { useSignOutFlow, type SignOutFlowProps } from './use-sign-out-flow';

export interface ProfileScreenProps extends SignOutFlowProps {
  /** The user's roles across every company. Rejects when the read fails, e.g. offline. */
  fetchRoles: (userId: string) => Promise<AppRole[]>;
  /** The person's name and phone. Rejects when the read fails, e.g. offline. */
  fetchProfile: (userId: string) => Promise<Profile>;
  /** Saves the name and phone and gives back the saved row. Rejects when refused. */
  saveProfile: (userId: string, profile: Profile) => Promise<Profile>;
  avatar: AvatarApi;
  /** Opens the change-password screen. */
  onChangePassword: () => void;
  /** Opens the delete-account screen. */
  onDeleteAccount: () => void;
  netInfo?: NetSource;
}

type Roles = AppRole[] | 'loading' | 'failed';

export function ProfileScreen({ user, fetchRoles, fetchProfile, saveProfile, avatar, onChangePassword, onDeleteAccount, netInfo, unsentCounts, signOut }: ProfileScreenProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const signOutFlow = useSignOutFlow({ user, unsentCounts, signOut });
  const toast = useToast();
  const online = useOnline(netInfo);
  const [roles, setRoles] = useState<Roles>('loading');
  const [profile, setProfile] = useState<Profile | 'loading' | 'failed'>('loading');
  const [editing, setEditing] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const picture = useAvatarUri(avatar);

  useEffect(() => {
    void avatar.refresh(user.id);
  }, [avatar, user.id]);

  const changePhoto = async () => {
    setPhotoBusy(true);
    const result = await avatar.change(user.id);
    setPhotoBusy(false);
    if (result === 'changed') toast(t('profile.photoSaved'));
    else if (result === 'denied') toast(t('profile.photoDenied'));
    else if (result === 'failed') toast(t('profile.photoFailed'));
  };

  const removePhoto = async () => {
    setPhotoBusy(true);
    const removed = await avatar.remove(user.id);
    setPhotoBusy(false);
    toast(t(removed ? 'profile.photoRemoved' : 'profile.photoFailed'));
  };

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

  useEffect(() => {
    let live = true;
    fetchProfile(user.id).then(
      (found) => live && setProfile(found),
      () => live && setProfile('failed'),
    );
    return () => {
      live = false;
    };
  }, [fetchProfile, user.id]);

  const save = async (next: Profile) => {
    try {
      setProfile(await saveProfile(user.id, next));
      setEditing(false);
      toast(t('profile.saved'));
    } catch {
      toast(t('profile.saveFailed'));
    }
  };

  return (
    <Screen>
      <ScreenTitle screen="profile" />
      <View style={styles.who}>
        <Avatar label={typeof profile === 'object' ? profile.fullName : user.email} size={96} uri={picture} />
        <View style={styles.photoButtons}>
          <Button
            kind="ghost"
            label={t('profile.changePhoto')}
            disabled={!online || photoBusy}
            busy={photoBusy}
            onPress={() => void changePhoto()}
          />
          {picture ? (
            <Button kind="ghost" label={t('profile.removePhoto')} disabled={!online || photoBusy} onPress={() => void removePhoto()} />
          ) : null}
        </View>
      </View>

      <OfflineBanner message={t('profile.editOffline')} netInfo={netInfo} />

      {profile === 'loading' ? (
        <Skeleton rows={2} />
      ) : editing && typeof profile === 'object' ? (
        <ProfileEditForm initial={profile} onSave={save} onCancel={() => setEditing(false)} />
      ) : (
        <Loaded>
          <Card>
            <Text variant="small" color={colors.muted}>{t('profile.name')}</Text>
            {profile === 'failed' ? (
              <Text color={colors.muted}>{t('profile.profileOffline')}</Text>
            ) : (
              <Text bold>{profile.fullName}</Text>
            )}
            {profile !== 'failed' ? (
              <>
                <Text variant="small" color={colors.muted}>{t('profile.phone')}</Text>
                <Text bold={profile.phone !== null} color={profile.phone ? undefined : colors.muted}>
                  {profile.phone ?? t('profile.phoneNone')}
                </Text>
              </>
            ) : null}
          </Card>
          <Button
            kind="secondary"
            label={t('profile.edit')}
            disabled={!online || profile === 'failed'}
            onPress={() => setEditing(true)}
          />
        </Loaded>
      )}

      <Card>
        <Text variant="small" color={colors.muted}>{t('profile.email')}</Text>
        <Text bold>{user.email}</Text>
      </Card>

      {roles === 'loading' ? (
        <Skeleton rows={1} />
      ) : (
        <Loaded>
          <Card>
            <Text variant="small" color={colors.muted}>{t('profile.roles')}</Text>
            {roles === 'failed' || roles.length === 0 ? (
              <Text color={colors.muted}>{t('profile.rolesOffline')}</Text>
            ) : (
              roles.map((role) => <Text key={role} bold>{t(`roles.${role}`)}</Text>)
            )}
          </Card>
        </Loaded>
      )}

      {user.noPassword ? (
        <UseWebNotice />
      ) : (
        <Button kind="secondary" label={t('profile.changePassword')} disabled={!online} onPress={onChangePassword} />
      )}
      <Button kind="secondary" label={t('common.signOut')} onPress={() => void signOutFlow.start()} />
      {user.noPassword ? null : (
        <Button kind="ghost" label={t('profile.deleteAccount')} disabled={!online} onPress={onDeleteAccount} />
      )}
      {signOutFlow.dialog}
    </Screen>
  );
}

const styles = StyleSheet.create({
  who: { alignItems: 'center', paddingVertical: space.md, gap: space.sm },
  photoButtons: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.sm },
});
