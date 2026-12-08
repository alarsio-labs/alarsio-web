import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { Stack } from 'expo-router';
import { Linking } from 'react-native';

import i18n from '../../i18n';
import { palettes } from '../../theme';
import { contrast } from '../../ui/test-support/contrast';
import { colourOf, inBothSchemes } from '../../ui/test-support/scheme';
import { SettingsScreen, type SettingsScreenProps } from '../SettingsScreen';

jest.mock('expo-router', () => ({ Stack: { Screen: jest.fn(() => null) } }));

const user = { id: '0a000000-0000-4000-8000-00000000000a', email: 'a@x.in' };

const show = (props: Partial<SettingsScreenProps> = {}) =>
  render(
    <SettingsScreen
      user={user}
      appVersion="0.1.1"
      buildNumber="12"
      unsentCounts={async () => ({ waiting: 0, needFix: 0 })}
      signOut={jest.fn()}
      onChangeLanguage={jest.fn()}
      onChangeAppearance={jest.fn()}
      {...props}
    />,
  );

describe('SettingsScreen', () => {
  afterEach(() => jest.restoreAllMocks());

  it('sets the header title', async () => {
    await show();
    expect(jest.mocked(Stack.Screen).mock.calls.at(-1)![0]).toEqual({ options: { title: 'Settings' } });
  });

  it('shows the Notifications card only when it can run, and flips the switch', async () => {
    await show();
    expect(screen.queryByText('Notifications')).toBeNull();
    await screen.unmount();

    const setOn = jest.fn(async (on: boolean) => (on ? ('on' as const) : ('off' as const)));
    await show({ push: { isOn: async () => true, setOn } });
    await fireEvent.press(await screen.findByRole('button', { name: 'Turn off notifications' }));
    expect(setOn).toHaveBeenCalledWith(false);
    await fireEvent.press(await screen.findByRole('button', { name: 'Turn on notifications' }));
    expect(setOn).toHaveBeenLastCalledWith(true);
  });

  it('shows the Photos switch only when it can run, off by default, and saves the choice', async () => {
    await show();
    expect(screen.queryByText('Photos')).toBeNull();
    await screen.unmount();

    const setWifiOnly = jest.fn(async () => undefined);
    await show({ photos: { isWifiOnly: async () => false, setWifiOnly } });
    const toggle = await screen.findByRole('switch', { name: 'Upload photos on Wi-Fi only' });
    expect(toggle.props.value).toBe(false);
    await fireEvent(toggle, 'valueChange', true);
    expect(setWifiOnly).toHaveBeenCalledWith(true);
    expect(screen.getByRole('switch', { name: 'Upload photos on Wi-Fi only' }).props.value).toBe(true);
    await fireEvent(screen.getByRole('switch', { name: 'Upload photos on Wi-Fi only' }), 'valueChange', false);
    expect(setWifiOnly).toHaveBeenLastCalledWith(false);
  });

  it('shows the saved choice when it was on', async () => {
    await show({ photos: { isWifiOnly: async () => true, setWifiOnly: async () => undefined } });
    expect((await screen.findByRole('switch', { name: 'Upload photos on Wi-Fi only' })).props.value).toBe(true);
  });

  it('puts the switch back when the choice could not be saved', async () => {
    let saved = false;
    const photos = { isWifiOnly: async () => saved, setWifiOnly: async () => { throw new Error('disk'); } };
    await show({ photos });
    await fireEvent(await screen.findByRole('switch', { name: 'Upload photos on Wi-Fi only' }), 'valueChange', true);
    await act(async () => undefined);
    expect(screen.getByRole('switch', { name: 'Upload photos on Wi-Fi only' }).props.value).toBe(saved);
  });

  it('says how to allow notifications when the phone refuses', async () => {
    await show({ push: { isOn: async () => false, setOn: async () => 'denied' } });
    await fireEvent.press(await screen.findByRole('button', { name: 'Turn on notifications' }));
    expect(await screen.findByText(/Allow notifications for Alarsio/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Turn on notifications' })).toBeTruthy();
  });

  it('shows the version and the build', async () => {
    await show();
    expect(screen.getByText('Version 0.1.1')).toBeTruthy();
    expect(screen.getByText('Build 12')).toBeTruthy();
  });

  it('leaves the build line out when the app cannot tell the build', async () => {
    await show({ buildNumber: undefined });
    expect(screen.getByText('Version 0.1.1')).toBeTruthy();
    expect(screen.queryByText(/Build/)).toBeNull();
  });

  it('opens the privacy, terms and contact pages in the browser', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await show();
    await fireEvent.press(screen.getByRole('link', { name: 'Privacy policy' }));
    expect(open).toHaveBeenLastCalledWith('https://alarsio.com/privacy');
    await fireEvent.press(screen.getByRole('link', { name: 'Terms of use' }));
    expect(open).toHaveBeenLastCalledWith('https://alarsio.com/terms');
    await fireEvent.press(screen.getByRole('link', { name: 'Contact us' }));
    expect(open).toHaveBeenLastCalledWith('https://alarsio.com/contact');
  });

  it('survives a phone with no browser to open a link', async () => {
    jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no browser'));
    await show();
    await fireEvent.press(screen.getByRole('link', { name: 'Terms of use' }));
    expect(screen.getByText('Terms of use')).toBeTruthy();
  });

  it('offers System, Light and Dark, and saves the one pressed', async () => {
    const onChangeAppearance = jest.fn();
    await show({ onChangeAppearance });
    expect(screen.getByRole('button', { name: 'System' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Light' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Dark' }));
    expect(onChangeAppearance).toHaveBeenCalledWith('dark');
  });

  it('offers English and Hindi, and saves the one pressed', async () => {
    const onChangeLanguage = jest.fn();
    await show({ onChangeLanguage });
    await fireEvent.press(screen.getByRole('button', { name: 'हिन्दी' }));
    expect(onChangeLanguage).toHaveBeenCalledWith('hi');
    await fireEvent.press(screen.getByRole('button', { name: 'English' }));
    expect(onChangeLanguage).toHaveBeenCalledWith('en');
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
      expect(screen.getByText('संस्करण 0.1.1')).toBeTruthy();
      expect(screen.getByText('बिल्ड 12')).toBeTruthy();
      expect(screen.getByRole('link', { name: 'उपयोग की शर्तें' })).toBeTruthy();
      expect(screen.getByRole('link', { name: 'हमसे संपर्क करें' })).toBeTruthy();
      await screen.unmount();
    } finally {
      await act(() => i18n.changeLanguage('en'));
    }
  });

  it('follows the light or dark setting of the phone', async () => {
    expect(
      await inBothSchemes(
        () => show(),
        () => colourOf(screen.getByText('Version 0.1.1')),
      ),
    ).toEqual({ light: palettes.light.muted, dark: palettes.dark.muted });
  });

  it.each(['light', 'dark'] as const)('has AA contrast for its muted and normal text on the card in %s', (scheme) => {
    expect(contrast(palettes[scheme].muted, palettes[scheme].card)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palettes[scheme].text, palettes[scheme].card)).toBeGreaterThanOrEqual(4.5);
  });
});
