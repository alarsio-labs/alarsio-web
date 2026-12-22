// Delete my account (ADR-066): what goes, what stays, the password again, then a last question.
// Online only, never queued. Owner: Identity (Manish).

import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { SignedInUser } from '../auth/auth-client';
import type { DeleteResult } from '../auth/delete-account';
import { signOutWarning, type UnsentCounts } from '../auth/sign-out-warning';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { OfflineBanner, useOnline, type NetSource } from '../ui/OfflineBanner';
import { Screen } from '../ui/Screen';
import { Text } from '../ui/Text';
import { TextField } from '../ui/TextField';
import { useToast } from '../ui/Toast';
import { useTheme } from '../ui/useTheme';
import { ScreenTitle } from './ScreenTitle';
import { UseWebNotice } from './UseWebNotice';

export interface DeleteAccountScreenProps {
  user: SignedInUser;
  unsentCounts: (userId: string) => Promise<UnsentCounts>;
  /** True when the password is right. */
  checkPassword: (user: SignedInUser, password: string) => Promise<boolean>;
  deleteAccount: (userId: string) => Promise<DeleteResult>;
  signOut: () => Promise<void>;
  netInfo?: NetSource;
}

const GOES = ['goesAccess', 'goesSites', 'goesName', 'goesSignIn', 'goesInvites', 'goesPhoto'] as const;
const STAYS = ['staysRecords', 'staysAudit', 'staysHistory'] as const;
const FAILED = {
  soleOwner: 'delete.soleOwner',
  rateLimited: 'delete.rateLimited',
  needsRecentSignIn: 'delete.needsRecentSignIn',
  failed: 'delete.failed',
} as const;

export function DeleteAccountScreen({ user, unsentCounts, checkPassword, deleteAccount, signOut, netInfo }: DeleteAccountScreenProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const toast = useToast();
  const online = useOnline(netInfo);
  const [password, setPassword] = useState('');
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [unsent, setUnsent] = useState<string | null>(null);
  const live = useRef(true);

  useEffect(() => {
    live.current = true;
    void unsentCounts(user.id)
      .catch(() => null)
      .then((counts) => live.current && setUnsent(signOutWarning(counts)));
    return () => {
      live.current = false;
    };
  }, [unsentCounts, user.id]);

  const confirm = async () => {
    setAsking(false);
    setBusy(true);
    setPassword('');
    try {
      if (!(await checkPassword(user, password))) return toast(t('delete.wrongPassword'));
      const result = await deleteAccount(user.id);
      if (result !== 'deleted') return toast(t(FAILED[result]));
      toast(t('delete.done'));
      await signOut();
    } finally {
      if (live.current) setBusy(false);
    }
  };

  if (user.noPassword) {
    return (
      <Screen>
        <ScreenTitle screen="delete_account" />
        <UseWebNotice />
      </Screen>
    );
  }

  return (
    <Screen>
      <ScreenTitle screen="delete_account" />
      <Text>{t('delete.intro')}</Text>
      <Card>
        <Text bold>{t('delete.goesTitle')}</Text>
        {GOES.map((key) => (
          <Text key={key}>{`• ${t(`delete.${key}`)}`}</Text>
        ))}
      </Card>
      <Card>
        <Text bold>{t('delete.staysTitle')}</Text>
        {STAYS.map((key) => (
          <Text key={key}>{`• ${t(`delete.${key}`)}`}</Text>
        ))}
      </Card>
      {unsent ? (
        <Card>
          <Text bold>{t('delete.unsentTitle')}</Text>
          <Text>{unsent}</Text>
          <Text color={colors.muted}>{t('delete.unsentHint')}</Text>
        </Card>
      ) : null}
      <OfflineBanner message={t('delete.offline')} netInfo={netInfo} />
      <TextField
        label={t('delete.password')}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="current-password"
        editable={!busy}
      />
      <Button
        kind="secondary"
        label={t('delete.button')}
        disabled={!online || busy || password === ''}
        busy={busy}
        onPress={() => setAsking(true)}
      />
      <ConfirmDialog
        visible={asking}
        title={t('delete.confirmTitle')}
        message={t('delete.confirmBody')}
        confirmLabel={t('delete.button')}
        cancelLabel={t('delete.keep')}
        destructive
        onConfirm={() => void confirm()}
        onCancel={() => setAsking(false)}
      />
    </Screen>
  );
}
