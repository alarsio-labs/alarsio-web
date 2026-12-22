import { fireEvent, render, screen } from '@testing-library/react-native';

import type { ChangePasswordResult } from '../../auth/change-password';
import { ToastProvider } from '../../ui/Toast';
import { ChangePasswordScreen, type ChangePasswordScreenProps } from '../ChangePasswordScreen';

// The toast reads the safe-area insets, which need a native provider.
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({ Stack: { Screen: jest.fn(() => null) } }));
jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: { addEventListener: () => () => undefined },
}));

const connection = (isConnected: boolean) => ({
  addEventListener: (listener: (s: { isConnected: boolean; isInternetReachable: boolean }) => void) => {
    listener({ isConnected, isInternetReachable: isConnected });
    return () => undefined;
  },
});

const user = { id: '0a000000-0000-4000-8000-00000000000a', email: 'asha.rao@x.in' };
const NEW = 'a-new-password-9';

const show = (props: Partial<ChangePasswordScreenProps> = {}) =>
  render(
    <ToastProvider>
      <ChangePasswordScreen
        user={user}
        checkPassword={jest.fn(async () => true)}
        changePassword={jest.fn(async (): Promise<ChangePasswordResult> => 'changed')}
        netInfo={connection(true)}
        {...props}
      />
    </ToastProvider>,
  );

const fill = async (current: string, next: string, again: string) => {
  await fireEvent.changeText(screen.getByLabelText('Current password'), current);
  await fireEvent.changeText(screen.getByLabelText('New password'), next);
  await fireEvent.changeText(screen.getByLabelText('New password again'), again);
};
const submit = () => fireEvent.press(screen.getByRole('button', { name: 'Change password' }));
const disabled = () => screen.getByRole('button', { name: 'Change password' }).props.accessibilityState?.disabled;

describe('ChangePasswordScreen for a Google-only person', () => {
  it('asks for no password and points to the web', async () => {
    const checkPassword = jest.fn(async () => true);
    await show({ user: { ...user, noPassword: true }, checkPassword });
    expect(screen.queryByLabelText('Current password')).toBeNull();
    expect(screen.getByText(/sign in with Google/)).toBeTruthy();
    expect(checkPassword).not.toHaveBeenCalled();
  });
});

describe('ChangePasswordScreen', () => {
  it('keeps the button off until every field is filled, and while offline', async () => {
    await show();
    expect(disabled()).toBe(true);
    await fill('old', NEW, NEW);
    expect(disabled()).toBeFalsy();
    await screen.unmount();
    await show({ netInfo: connection(false) });
    await fill('old', NEW, NEW);
    expect(disabled()).toBe(true);
    expect(screen.getByText('Connect to the internet to change your password.')).toBeTruthy();
  });

  it('refuses a short or mismatched new password without asking the server', async () => {
    const checkPassword = jest.fn(async () => true);
    await show({ checkPassword });
    await fill('old', 'short', 'short');
    await submit();
    expect(await screen.findByText('Use a password of at least 12 characters.')).toBeTruthy();
    await fill('old', NEW, 'a-different-pass-9');
    await submit();
    expect(await screen.findByText('The two new passwords do not match.')).toBeTruthy();
    expect(checkPassword).not.toHaveBeenCalled();
  });

  it('changes nothing when the current password is wrong', async () => {
    const changePassword = jest.fn();
    await show({ checkPassword: async () => false, changePassword });
    await fill('nope', NEW, NEW);
    await submit();
    expect(await screen.findByText(/current password is wrong/)).toBeTruthy();
    expect(changePassword).not.toHaveBeenCalled();
  });

  it('checks the current password, changes it, and clears the fields', async () => {
    const calls: string[] = [];
    const checkPassword = jest.fn(async () => (calls.push('check'), true));
    const changePassword = jest.fn(async (): Promise<ChangePasswordResult> => (calls.push('change'), 'changed'));
    await show({ checkPassword, changePassword });
    await fill('old', NEW, NEW);
    await submit();
    expect(await screen.findByText('Password changed. Your other devices are signed out.')).toBeTruthy();
    expect(checkPassword).toHaveBeenCalledWith(user, 'old');
    expect(changePassword).toHaveBeenCalledWith(NEW);
    expect(calls).toEqual(['check', 'change']);
    expect(screen.getByLabelText('New password').props.value).toBe('');
  });

  it('keeps what was typed when the server refuses', async () => {
    await show({ changePassword: async () => 'failed' });
    await fill('old', NEW, NEW);
    await submit();
    expect(await screen.findByText('Could not change the password. Nothing was changed.')).toBeTruthy();
    expect(screen.getByLabelText('New password').props.value).toBe(NEW);
  });
});
