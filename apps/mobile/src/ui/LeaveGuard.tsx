// Asks "Leave without saving?" when Back (the phone's button or the header arrow) would throw away typed text.

import { useNavigation } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ConfirmDialog } from './ConfirmDialog';

type BeforeRemove = { preventDefault: () => void; data: { action: unknown } };

export function LeaveGuard({ dirty }: { dirty: boolean }) {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const [pending, setPending] = useState<unknown>(null);
  // Set when the user chose Leave, so the replayed move is not stopped again.
  const leaving = useRef(false);

  useEffect(
    () =>
      navigation.addListener('beforeRemove', (e: BeforeRemove) => {
        if (!dirty || leaving.current) return;
        e.preventDefault();
        setPending(e.data.action);
      }),
    [navigation, dirty],
  );

  const leave = () => {
    leaving.current = true;
    navigation.dispatch(pending as Parameters<typeof navigation.dispatch>[0]);
    setPending(null);
  };

  return (
    <ConfirmDialog
      visible={pending !== null}
      title={t('leaveGuard.title')}
      message={t('leaveGuard.message')}
      confirmLabel={t('leaveGuard.leave')}
      cancelLabel={t('leaveGuard.stay')}
      destructive
      onConfirm={leave}
      onCancel={() => setPending(null)}
    />
  );
}
