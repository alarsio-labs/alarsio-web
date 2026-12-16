// Asks "Leave without saving?" when Back (the phone's button or the header arrow) would throw away typed text.

import { useNavigation } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ConfirmDialog } from './ConfirmDialog';

type BeforeRemove = { preventDefault: () => void; data: { action: unknown } };
type Nav = { dispatch(action: unknown): void; addListener(event: 'beforeRemove', listener: (e: BeforeRemove) => void): () => void };

export function LeaveGuard({ dirty }: { dirty: boolean }) {
  const { t } = useTranslation();
  const navigation = useNavigation<Nav>();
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
    navigation.dispatch(pending);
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
