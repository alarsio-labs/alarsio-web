import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { ComponentProps } from 'react';

import { CaptureAccessContext } from '../../auth/capture-access-context';
import type { CaptureAccess } from '../../auth/role';
import { SessionUserContext } from '../../auth/session-user';
import { AppHeader } from '../AppHeader';

// The header reads the safe-area insets, which need a native provider.
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({ router: { navigate: jest.fn() } }));
// The phone reports no connection.
jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: {
    addEventListener: (listener: (s: { isConnected: boolean; isInternetReachable: boolean }) => void) => {
      listener({ isConnected: false, isInternetReachable: false });
      return () => undefined;
    },
  },
}));

const USER = { id: '11111111-0000-4000-8000-00000000000a', email: 'asha.rao@example.com' };

const show = (access: CaptureAccess, header: Partial<ComponentProps<typeof AppHeader>> = {}) =>
  render(
    <SessionUserContext.Provider value={USER}>
      <CaptureAccessContext.Provider value={access}>
        <AppHeader title="Today" showSync={false} {...header} />
      </CaptureAccessContext.Provider>
    </SessionUserContext.Provider>,
  );

describe('AppHeader offline line', () => {
  it('tells a supervisor the work is saved on the phone', async () => {
    await show('capture');
    expect(screen.getByText('No internet. Your work is saved on this phone.')).toBeTruthy();
  });

  it('tells an owner the web needs a connection', async () => {
    await show('web');
    expect(screen.getByText('No internet. Connect to open alarsio.com.')).toBeTruthy();
    expect(screen.queryByText(/saved on this phone/)).toBeNull();
  });
});

describe('AppHeader account circle', () => {
  it('shows the initials and opens More, where the account is', async () => {
    await show('capture');
    await fireEvent.press(screen.getByRole('button', { name: 'Your account' }));
    expect(router.navigate).toHaveBeenCalledWith('/more');
    expect(screen.getByText('AR', { includeHiddenElements: true })).toBeTruthy();
  });

  it('is left out of a detail screen, which has the back arrow', async () => {
    await show('capture', { onBack: jest.fn() });
    expect(screen.queryByRole('button', { name: 'Your account' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Back' })).toBeTruthy();
  });
});
