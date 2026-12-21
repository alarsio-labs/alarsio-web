import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import i18n from '../../i18n';
import { palettes } from '../../theme';
import { contrast } from '../../ui/test-support/contrast';
import { colourOf, inBothSchemes } from '../../ui/test-support/scheme';
import { MoreScreen, type MoreScreenProps } from '../MoreScreen';

const show = (props: Partial<MoreScreenProps> = {}) =>
  render(<MoreScreen onOpenProfile={jest.fn()} onOpenSettings={jest.fn()} {...props} />);

describe('MoreScreen', () => {
  afterEach(() => jest.restoreAllMocks());

  it('opens Profile and Settings', async () => {
    const onOpenProfile = jest.fn();
    const onOpenSettings = jest.fn();
    await show({ onOpenProfile, onOpenSettings });
    await fireEvent.press(screen.getByRole('button', { name: 'Profile, Your email and role' }));
    expect(onOpenProfile).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Settings, Colours, language, legal and version' }));
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it('opens email and WhatsApp help', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await show();
    await fireEvent.press(screen.getByRole('button', { name: 'Email support' }));
    expect(open).toHaveBeenCalledWith('mailto:alarsio.team@gmail.com');
    await fireEvent.press(screen.getByRole('button', { name: 'WhatsApp support' }));
    expect(open).toHaveBeenCalledWith('https://wa.me/917977239722');
  });

  it('shows Report a problem only when it can open the mail', async () => {
    await show();
    expect(screen.queryByRole('button', { name: 'Report a problem' })).toBeNull();
    await screen.unmount();

    const onReportProblem = jest.fn();
    await show({ onReportProblem });
    await fireEvent.press(screen.getByRole('button', { name: 'Report a problem' }));
    expect(onReportProblem).toHaveBeenCalledTimes(1);
  });

  it('shows the update card only when a newer version is given, and opens the download page', async () => {
    await show();
    expect(screen.queryByRole('header', { name: 'A newer version is ready' })).toBeNull();
    await screen.unmount();

    const onOpen = jest.fn();
    await show({ update: { version: '0.2.0', onOpen } });
    expect(screen.getByRole('header', { name: 'A newer version is ready' })).toBeTruthy();
    expect(screen.getByText(/Version 0\.2\.0 can be downloaded/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Open download page' }));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('shows the tutorial link only when it can open the tutorial', async () => {
    await show();
    expect(screen.queryByRole('button', { name: 'How Alarsio works' })).toBeNull();
    await screen.unmount();

    const onOpenTutorial = jest.fn();
    await show({ onOpenTutorial });
    await fireEvent.press(screen.getByRole('button', { name: 'How Alarsio works' }));
    expect(onOpenTutorial).toHaveBeenCalledTimes(1);
  });

  it('no longer holds the language, colours or sign-out, which moved to Settings and Profile', async () => {
    await show();
    expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Dark' })).toBeNull();
    expect(screen.queryByText('Language')).toBeNull();
  });

  it('reads in Hindi when the language is Hindi', async () => {
    try {
      await act(() => i18n.changeLanguage('hi'));
      await show();
      expect(screen.getByText('प्रोफ़ाइल')).toBeTruthy();
      expect(screen.getByText('सेटिंग')).toBeTruthy();
      expect(screen.getByText('मदद और जानकारी')).toBeTruthy();
      await screen.unmount();
    } finally {
      await act(() => i18n.changeLanguage('en'));
    }
  });

  it('follows the light or dark setting of the phone', async () => {
    expect(
      await inBothSchemes(
        () => show(),
        () => colourOf(screen.getByText('Your email and role')),
      ),
    ).toEqual({ light: palettes.light.muted, dark: palettes.dark.muted });
  });

  it.each(['light', 'dark'] as const)('has AA contrast for its hints and text on the card in %s', (scheme) => {
    expect(contrast(palettes[scheme].muted, palettes[scheme].card)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palettes[scheme].text, palettes[scheme].card)).toBeGreaterThanOrEqual(4.5);
  });
});
