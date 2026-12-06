// Change my password, opened from Profile. The sign-in gate in _layout.tsx has already let the user through.

import { changeMyPassword, checkPassword } from '../auth/app-auth';
import { useSessionUser } from '../auth/session-user';
import { ChangePasswordScreen } from '../screens/ChangePasswordScreen';

export default function ChangePasswordRoute() {
  const user = useSessionUser();
  if (!user) return null;
  return <ChangePasswordScreen user={user} checkPassword={checkPassword} changePassword={changeMyPassword} />;
}
