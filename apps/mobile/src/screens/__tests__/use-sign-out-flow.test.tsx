import { act, fireEvent, render, screen, within } from '@testing-library/react-native';

import i18n from '../../i18n';
import { Button } from '../../ui/Button';
import { ToastProvider } from '../../ui/Toast';
import { useSignOutFlow, type SignOutFlowProps } from '../use-sign-out-flow';

// The toast reads the safe-area insets, which need a native provider.
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);

const user = { id: '0a000000-0000-4000-8000-00000000000a', email: 'a@x.in' };
const none = async () => ({ waiting: 0, needFix: 0 });

function Harness(props: SignOutFlowProps) {
  const { start, dialog } = useSignOutFlow(props);
  return (
    <>
      <Button label="Start" onPress={() => void start()} />
      {dialog}
    </>
  );
}

const show = (props: Partial<SignOutFlowProps> = {}) =>
  render(
    <ToastProvider>
      <Harness user={user} unsentCounts={none} signOut={jest.fn(async () => undefined)} {...props} />
    </ToastProvider>,
  );
const start = async () => fireEvent.press(screen.getByRole('button', { name: 'Start' }));
const dialog = () => within(screen.getByTestId('confirm-dialog'));

describe('useSignOutFlow', () => {
  it('asks every time, and signs out only after the user confirms', async () => {
    const signOut = jest.fn(async () => undefined);
    await show({ signOut });
    await start();

    expect(await screen.findByText('You will need your email and password to sign in again.')).toBeTruthy();
    expect(signOut).not.toHaveBeenCalled();
    await fireEvent.press(dialog().getByRole('button', { name: 'Sign out' }));
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('confirm-dialog')).toBeNull();
  });

  it('keeps the session when the user stays signed in', async () => {
    const signOut = jest.fn(async () => undefined);
    await show({ signOut });
    await start();
    await fireEvent.press(await dialog().findByRole('button', { name: 'Stay signed in' }));

    expect(signOut).not.toHaveBeenCalled();
    expect(screen.queryByTestId('confirm-dialog')).toBeNull();
    await start();
    expect(await screen.findByTestId('confirm-dialog')).toBeTruthy();
  });

  it('warns about unsent records in the dialog, and still never blocks', async () => {
    const signOut = jest.fn(async () => undefined);
    await show({ signOut, unsentCounts: async () => ({ waiting: 2, needFix: 1 }) });
    await start();

    expect(await screen.findByText(/2 records waiting to send/)).toBeTruthy();
    expect(screen.getByText(/1 record need a fix/)).toBeTruthy();
    await fireEvent.press(dialog().getByRole('button', { name: 'Sign out' }));
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it('says it could not check when counting fails, and signs out only on confirm', async () => {
    const signOut = jest.fn(async () => undefined);
    await show({ signOut, unsentCounts: () => Promise.reject(new Error('db')) });
    await start();

    expect(await screen.findByText(/Could not check/)).toBeTruthy();
    expect(signOut).not.toHaveBeenCalled();
  });

  it('opens one dialog however many times the button is tapped', async () => {
    const unsentCounts = jest.fn(none);
    await show({ unsentCounts });
    await start();
    await start();

    expect(await screen.findByTestId('confirm-dialog')).toBeTruthy();
    expect(unsentCounts).toHaveBeenCalledTimes(1);
  });

  it('shows a toast, never the error text, when sign-out fails', async () => {
    await show({ signOut: () => Promise.reject(new Error('secret failure')) });
    await start();
    await fireEvent.press(await dialog().findByRole('button', { name: 'Sign out' }));

    expect(await screen.findByText('Could not sign out. Close the app and open it again, then try once more.')).toBeTruthy();
    expect(screen.queryByText(/secret failure/)).toBeNull();
  });

  it('asks in Hindi when the language is Hindi', async () => {
    await act(async () => {
      await i18n.changeLanguage('hi');
    });
    try {
      await show();
      await fireEvent.press(screen.getByRole('button', { name: 'Start' }));
      expect(await screen.findByText('साइन आउट करें?')).toBeTruthy();
      expect(screen.getByText('साइन इन रहें')).toBeTruthy();
    } finally {
      await screen.unmount();
      await act(async () => {
        await i18n.changeLanguage('en');
      });
    }
  });
});
