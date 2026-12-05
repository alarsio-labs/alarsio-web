import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { Stack } from 'expo-router';
import { Linking } from 'react-native';

import i18n from '../../i18n';
import { palettes } from '../../theme';
import { contrast } from '../../ui/test-support/contrast';
import { colourOf, inBothSchemes } from '../../ui/test-support/scheme';
import { ProfileScreen, type ProfileScreenProps } from '../ProfileScreen';

jest.mock('expo-router', () => ({ Stack: { Screen: jest.fn(() => null) } }));

const user = { id: '0a000000-0000-4000-8000-00000000000a', email: 'asha.rao@x.in' };
const counts = async () => ({ waiting: 0, needFix: 0 });

const show = (props: Partial<ProfileScreenProps> = {}) =>
  render(
    <ProfileScreen
      user={user}
      fetchRoles={async () => ['supervisor']}
      unsentCounts={counts}
      signOut={jest.fn()}
      {...props}
    />,
  );

describe('ProfileScreen', () => {
  afterEach(() => jest.restoreAllMocks());

  it('shows the initials, the email and the role, and nothing else about the person', async () => {
    await show();
    expect(screen.getByText('AR', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText('asha.rao@x.in')).toBeTruthy();
    expect(await screen.findByText('Supervisor')).toBeTruthy();
    expect(screen.queryByText(/phone|name/i)).toBeNull();
  });

  it('sets the header title', async () => {
    await show();
    expect(jest.mocked(Stack.Screen).mock.calls.at(-1)![0]).toEqual({ options: { title: 'Profile' } });
  });

  it('shows Loading while the role is read', async () => {
    await show({ fetchRoles: () => new Promise(() => undefined) });
    expect(screen.getByLabelText('Loading')).toBeTruthy();
  });

  it('lists each role once, even when the user holds it in two companies', async () => {
    await show({ fetchRoles: async () => ['owner', 'owner', 'accountant'] });
    expect(await screen.findByText('Owner')).toBeTruthy();
    expect(screen.getAllByText('Owner')).toHaveLength(1);
    expect(screen.getByText('Accountant')).toBeTruthy();
  });

  it('says to connect when the role cannot be read, and invents none', async () => {
    await show({ fetchRoles: async () => Promise.reject(new Error('offline')) });
    expect(await screen.findByText('Connect to the internet to see your role.')).toBeTruthy();
    expect(screen.queryByText('Supervisor')).toBeNull();
  });

  it('opens the reset-password page in the browser', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await show();
    await fireEvent.press(screen.getByRole('link', { name: 'Reset password' }));
    expect(open).toHaveBeenCalledWith('https://alarsio.com/forgot-password');
  });

  it('asks before it signs out', async () => {
    const signOut = jest.fn(async () => undefined);
    await show({ signOut });
    await fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByText('Sign out?')).toBeTruthy();
    expect(signOut).not.toHaveBeenCalled();
    await fireEvent.press(within(screen.getByTestId('confirm-dialog')).getByRole('button', { name: 'Sign out' }));
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it('reads in Hindi when the language is Hindi', async () => {
    try {
      await act(() => i18n.changeLanguage('hi'));
      await show();
      expect(await screen.findByText('सुपरवाइज़र')).toBeTruthy();
      expect(screen.getByRole('link', { name: 'पासवर्ड रीसेट करें' })).toBeTruthy();
      await screen.unmount();
    } finally {
      await act(() => i18n.changeLanguage('en'));
    }
  });

  it('follows the light or dark setting of the phone', async () => {
    expect(
      await inBothSchemes(
        () => show(),
        () => colourOf(screen.getByText('Email')),
      ),
    ).toEqual({ light: palettes.light.muted, dark: palettes.dark.muted });
  });

  it.each(['light', 'dark'] as const)('has AA contrast for its muted and normal text on the card in %s', (scheme) => {
    expect(contrast(palettes[scheme].muted, palettes[scheme].card)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palettes[scheme].text, palettes[scheme].card)).toBeGreaterThanOrEqual(4.5);
  });
});
