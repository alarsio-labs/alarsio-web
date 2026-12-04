// Sign-out, asked every time. The dialog also warns about unsent records but never blocks (ADR-020).
// Owner: Identity (Ishant). Issue #56. Used by the More tab.

import { useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import type { SignedInUser } from '../auth/auth-client';
import { signOutWarning, type UnsentCounts } from '../auth/sign-out-warning';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { useToast } from '../ui/Toast';

export interface SignOutFlowProps {
  user: SignedInUser;
  /** This user's unsent records, split by whether they will resend. */
  unsentCounts: (userId: string) => Promise<UnsentCounts>;
  signOut: () => Promise<void>;
}

export function useSignOutFlow({ user, unsentCounts, signOut }: SignOutFlowProps): { start: () => Promise<void>; dialog: ReactNode } {
  const { t } = useTranslation();
  const toast = useToast();
  const busy = useRef(false);
  // The dialog text while it is open, else null.
  const [message, setMessage] = useState<string | null>(null);

  const start = async () => {
    if (busy.current) return;
    busy.current = true;
    const counts = await unsentCounts(user.id).catch(() => null);
    setMessage(signOutWarning(counts) ?? t('account.confirmBody'));
  };

  const cancel = () => {
    busy.current = false;
    setMessage(null);
  };

  const confirm = async () => {
    setMessage(null);
    try {
      await signOut();
    } catch {
      toast(t('account.failed'));
    } finally {
      busy.current = false;
    }
  };

  const dialog = (
    <ConfirmDialog
      visible={message !== null}
      title={t('account.confirmTitle')}
      message={message ?? undefined}
      confirmLabel={t('common.signOut')}
      cancelLabel={t('account.stay')}
      destructive
      onConfirm={() => void confirm()}
      onCancel={cancel}
    />
  );
  return { start, dialog };
}
