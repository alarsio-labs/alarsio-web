// Change my password: the current one, then the new one twice. Online only. Owner: Identity (Manish).

import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { SignedInUser } from '../auth/auth-client';
import { isStrongEnough, type ChangePasswordResult } from '../auth/change-password';
import { Button } from '../ui/Button';
import { OfflineBanner, useOnline, type NetSource } from '../ui/OfflineBanner';
import { Screen } from '../ui/Screen';
import { Text } from '../ui/Text';
import { TextField } from '../ui/TextField';
import { useToast } from '../ui/Toast';
import { ScreenTitle } from './ScreenTitle';
import { UseWebNotice } from './UseWebNotice';

export interface ChangePasswordScreenProps {
  user: SignedInUser;
  /** True when the password is right. */
  checkPassword: (user: SignedInUser, password: string) => Promise<boolean>;
  changePassword: (newPassword: string) => Promise<ChangePasswordResult>;
  netInfo?: NetSource;
}

const RESULT = {
  changed: 'changePassword.done',
  weak: 'changePassword.weak',
  failed: 'changePassword.failed',
  othersStillSignedIn: 'changePassword.othersStillSignedIn',
} as const;

export function ChangePasswordScreen({ user, checkPassword, changePassword, netInfo }: ChangePasswordScreenProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const online = useOnline(netInfo);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const live = useRef(true);

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  const save = async () => {
    if (!isStrongEnough(next)) return toast(t('changePassword.weak'));
    if (next !== again) return toast(t('changePassword.mismatch'));
    setBusy(true);
    try {
      if (!(await checkPassword(user, current))) return toast(t('changePassword.wrongPassword'));
      const result = await changePassword(next);
      toast(t(RESULT[result]));
      if (result === 'changed' && live.current) {
        setCurrent('');
        setNext('');
        setAgain('');
      }
    } finally {
      if (live.current) setBusy(false);
    }
  };

  if (user.noPassword) {
    return (
      <Screen>
        <ScreenTitle screen="change_password" />
        <UseWebNotice />
      </Screen>
    );
  }

  return (
    <Screen>
      <ScreenTitle screen="change_password" />
      <Text>{t('changePassword.intro')}</Text>
      <OfflineBanner message={t('changePassword.offline')} netInfo={netInfo} />
      <TextField
        label={t('changePassword.current')}
        value={current}
        onChangeText={setCurrent}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="current-password"
        editable={!busy}
      />
      <TextField
        label={t('changePassword.new')}
        value={next}
        onChangeText={setNext}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
        editable={!busy}
      />
      <TextField
        label={t('changePassword.again')}
        value={again}
        onChangeText={setAgain}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
        editable={!busy}
      />
      <Button
        label={t('changePassword.button')}
        disabled={!online || busy || current === '' || next === '' || again === ''}
        busy={busy}
        onPress={() => void save()}
      />
    </Screen>
  );
}
