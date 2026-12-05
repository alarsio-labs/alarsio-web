// Delete my account, opened from Profile. The sign-in gate in _layout.tsx has already let the user through.

import { avatar, checkPassword, deleteMyAccount, signOutKeepingNothingBehind, unsentCounts } from '../auth/app-auth';
import { useSessionUser } from '../auth/session-user';
import { DeleteAccountScreen } from '../screens/DeleteAccountScreen';

export default function DeleteAccountRoute() {
  const user = useSessionUser();
  if (!user) return null;
  return (
    <DeleteAccountScreen
      user={user}
      unsentCounts={unsentCounts}
      avatar={avatar}
      checkPassword={checkPassword}
      deleteAccount={deleteMyAccount}
      signOut={signOutKeepingNothingBehind}
    />
  );
}
