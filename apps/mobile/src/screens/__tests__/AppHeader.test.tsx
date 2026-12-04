import { render, screen } from '@testing-library/react-native';

import { CaptureAccessContext } from '../../auth/capture-access-context';
import type { CaptureAccess } from '../../auth/role';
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

const show = (access: CaptureAccess) =>
  render(
    <CaptureAccessContext.Provider value={access}>
      <AppHeader title="Today" showSync={false} />
    </CaptureAccessContext.Provider>,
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
