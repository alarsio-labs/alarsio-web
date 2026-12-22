import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { Stack } from 'expo-router';

import type { AvatarApi } from '../../auth/avatar';
import i18n from '../../i18n';
import { palettes } from '../../theme';
import { contrast } from '../../ui/test-support/contrast';
import { colourOf, inBothSchemes } from '../../ui/test-support/scheme';
import { ProfileScreen, type ProfileScreenProps } from '../ProfileScreen';

jest.mock('expo-router', () => ({ Stack: { Screen: jest.fn(() => null) } }));
// Not the real NetInfo (a native module); each test passes its own connection through `netInfo`.
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, default: { addEventListener: () => () => undefined } }));

const connection = (isConnected: boolean) => ({
  addEventListener: (listener: (s: { isConnected: boolean; isInternetReachable: boolean }) => void) => {
    listener({ isConnected, isInternetReachable: isConnected });
    return () => undefined;
  },
});
const saved = { fullName: 'Asha Rao', phone: '+91 98765 43210' };

// A fake picture store: `uri` is what the circle shows.
const fakeAvatar = (over: Partial<AvatarApi> = {}, uri: string | null = null): AvatarApi => ({
  getUri: () => uri,
  subscribe: () => () => undefined,
  load: jest.fn(async () => undefined),
  refresh: jest.fn(async () => undefined),
  change: jest.fn(async () => 'cancelled' as const),
  remove: jest.fn(async () => true),
  clear: jest.fn(),
  ...over,
});

const user = { id: '0a000000-0000-4000-8000-00000000000a', email: 'asha.rao@x.in' };
const counts = async () => ({ waiting: 0, needFix: 0 });

const show = (props: Partial<ProfileScreenProps> = {}) =>
  render(
    <ProfileScreen
      user={user}
      fetchRoles={async () => ['supervisor']}
      fetchProfile={async () => saved}
      saveProfile={async (_id, next) => next}
      avatar={fakeAvatar()}
      onChangePassword={jest.fn()}
      onDeleteAccount={jest.fn()}
      netInfo={connection(true)}
      unsentCounts={counts}
      signOut={jest.fn()}
      {...props}
    />,
  );

describe('ProfileScreen', () => {
  afterEach(() => jest.restoreAllMocks());

  it('shows the initials, the name, the phone, the email and the role', async () => {
    await show();
    expect(screen.getByText('AR', { includeHiddenElements: true })).toBeTruthy();
    expect(await screen.findByText('Asha Rao')).toBeTruthy();
    expect(screen.getByText('+91 98765 43210')).toBeTruthy();
    expect(screen.getByText('asha.rao@x.in')).toBeTruthy();
    expect(await screen.findByText('Supervisor')).toBeTruthy();
  });

  it('offers change password and delete account to a person with a password', async () => {
    await show();
    expect(screen.getByText('Change password')).toBeTruthy();
    expect(screen.getByText('Delete account')).toBeTruthy();
    expect(screen.queryByText(/sign in with Google/)).toBeNull();
  });

  it('hides change password and delete account for a Google-only person, and points to the web', async () => {
    await show({ user: { ...user, noPassword: true } });
    expect(screen.queryByText('Change password')).toBeNull();
    expect(screen.queryByText('Delete account')).toBeNull();
    expect(screen.getByText(/sign in with Google/)).toBeTruthy();
    expect(screen.getByText('Open alarsio.com')).toBeTruthy();
  });

  it('says "Not added" when there is no phone', async () => {
    await show({ fetchProfile: async () => ({ fullName: 'Asha Rao', phone: null }) });
    expect(await screen.findByText('Not added')).toBeTruthy();
  });

  it('shows the email initials and a note when the name cannot be read, and edit is off', async () => {
    await show({ fetchProfile: async () => Promise.reject(new Error('offline')) });
    expect(await screen.findByText('Connect to the internet to see your name and phone.')).toBeTruthy();
    expect(screen.getByText('AR', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Edit name and phone' }).props.accessibilityState?.disabled).toBe(true);
  });

  it('turns Edit off while the phone has no connection', async () => {
    await show({ netInfo: connection(false) });
    await screen.findByText('Asha Rao');
    expect(screen.getByRole('button', { name: 'Edit name and phone' }).props.accessibilityState?.disabled).toBe(true);
    expect(screen.getByText('Connect to the internet to edit your profile.')).toBeTruthy();
  });

  it('saves the trimmed name and a blank phone as null, then shows the saved values', async () => {
    const saveProfile = jest.fn(async (_id: string, next: { fullName: string; phone: string | null }) => next);
    await show({ saveProfile });
    await fireEvent.press(await screen.findByRole('button', { name: 'Edit name and phone' }));
    await fireEvent.changeText(screen.getByLabelText('Name'), '  Asha Rao Sharma ');
    await fireEvent.changeText(screen.getByLabelText('Phone'), '   ');
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(saveProfile).toHaveBeenCalledWith(user.id, { fullName: 'Asha Rao Sharma', phone: null });
    expect(await screen.findByText('Asha Rao Sharma')).toBeTruthy();
    expect(screen.getByText('Not added')).toBeTruthy();
  });

  it('refuses an empty name and a bad phone without calling save', async () => {
    const saveProfile = jest.fn();
    await show({ saveProfile });
    await fireEvent.press(await screen.findByRole('button', { name: 'Edit name and phone' }));
    await fireEvent.changeText(screen.getByLabelText('Name'), '  ');
    await fireEvent.changeText(screen.getByLabelText('Phone'), 'abc');
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText('Enter your name.')).toBeTruthy();
    expect(screen.getByText('Enter a phone number of 6 to 20 digits. You can use + and spaces.')).toBeTruthy();
    expect(saveProfile).not.toHaveBeenCalled();
  });

  it('keeps the form open and the old values when the save is refused', async () => {
    await show({ saveProfile: async () => Promise.reject(new Error('refused')) });
    await fireEvent.press(await screen.findByRole('button', { name: 'Edit name and phone' }));
    await fireEvent.changeText(screen.getByLabelText('Name'), 'Someone Else');
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByLabelText('Name').props.value).toBe('Someone Else');
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByText('Asha Rao')).toBeTruthy();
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

  it('opens the change-password screen, and turns the button off offline', async () => {
    const onChangePassword = jest.fn();
    await show({ onChangePassword });
    await fireEvent.press(screen.getByRole('button', { name: 'Change password' }));
    expect(onChangePassword).toHaveBeenCalledTimes(1);
    await screen.unmount();
    await show({ netInfo: connection(false) });
    expect(screen.getByRole('button', { name: 'Change password' }).props.accessibilityState?.disabled).toBe(true);
  });

  it('looks for a newer picture when it opens', async () => {
    const avatar = fakeAvatar();
    await show({ avatar });
    expect(avatar.refresh).toHaveBeenCalledWith(user.id);
  });

  it('shows the picture when there is one, and Remove photo only then', async () => {
    await show({ avatar: fakeAvatar({}, 'file:///a/avatar.jpg') });
    expect(screen.getByTestId('avatar-image', { includeHiddenElements: true }).props.source).toEqual({ uri: 'file:///a/avatar.jpg' });
    expect(screen.getByRole('button', { name: 'Remove photo' })).toBeTruthy();
  });

  it('shows no Remove photo button without a picture', async () => {
    await show();
    expect(screen.getByRole('button', { name: 'Change photo' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Remove photo' })).toBeNull();
  });

  it('changes the photo, and does nothing when the person cancels', async () => {
    const change = jest.fn(async () => 'cancelled' as const);
    await show({ avatar: fakeAvatar({ change }) });
    await fireEvent.press(screen.getByRole('button', { name: 'Change photo' }));
    expect(change).toHaveBeenCalledWith(user.id);
  });

  it('removes the photo', async () => {
    const remove = jest.fn(async () => true);
    await show({ avatar: fakeAvatar({ remove }, 'file:///a/avatar.jpg') });
    await fireEvent.press(screen.getByRole('button', { name: 'Remove photo' }));
    expect(remove).toHaveBeenCalledWith(user.id);
  });

  it('turns Change photo and Remove photo off while offline', async () => {
    await show({ netInfo: connection(false), avatar: fakeAvatar({}, 'file:///a/avatar.jpg') });
    expect(screen.getByRole('button', { name: 'Change photo' }).props.accessibilityState?.disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Remove photo' }).props.accessibilityState?.disabled).toBe(true);
  });

  it('opens the delete screen, and turns the button off while offline', async () => {
    const onDeleteAccount = jest.fn();
    await show({ onDeleteAccount });
    await fireEvent.press(screen.getByRole('button', { name: 'Delete account' }));
    expect(onDeleteAccount).toHaveBeenCalledTimes(1);
    await screen.unmount();
    await show({ netInfo: connection(false) });
    expect(screen.getByRole('button', { name: 'Delete account' }).props.accessibilityState?.disabled).toBe(true);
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
      expect(screen.getByRole('button', { name: 'पासवर्ड बदलें' })).toBeTruthy();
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
