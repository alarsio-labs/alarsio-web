import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import i18n from '../i18n';
import More from '../app/(tabs)/more';
import { fetchLatestVersion } from '../config/app-update';

// This file is not under src/app, so expo-router does not take it for a route.
// It checks the update check wiring: the phone's own version against what the web page names (ADR-079).
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '0.1.1' }, nativeBuildVersion: '2' } }));
jest.mock('../auth/app-auth', () => ({ unsentCounts: jest.fn() }));
jest.mock('../config/app-update', () => ({ ...jest.requireActual('../config/app-update'), fetchLatestVersion: jest.fn() }));

const named = (version: string | null) => jest.mocked(fetchLatestVersion).mockResolvedValue(version);
const card = () => screen.queryByRole('header', { name: 'A newer version is ready' });

describe('More route: update check', () => {
  beforeEach(() => jest.mocked(fetchLatestVersion).mockClear());
  afterEach(async () => {
    jest.restoreAllMocks();
    await act(async () => i18n.changeLanguage('en'));
  });

  it('offers the download page when the web names a higher version', async () => {
    named('0.2.0');
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await render(<More />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Open download page' }));
    expect(open).toHaveBeenCalledWith('https://alarsio.com/download');
  });

  it('opens the Hindi download page in Hindi', async () => {
    await act(async () => i18n.changeLanguage('hi'));
    named('0.2.0');
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await render(<More />);
    await fireEvent.press(await screen.findByRole('button', { name: 'डाउनलोड पेज खोलें' }));
    expect(open).toHaveBeenCalledWith('https://alarsio.com/hi/download');
  });

  it.each([
    ['the same version', '0.1.1'],
    ['an older version', '0.1.0'],
    ['no version', null],
  ])('shows nothing for %s', async (_name, version) => {
    named(version);
    await render(<More />);
    await act(async () => undefined);
    expect(fetchLatestVersion).toHaveBeenCalledTimes(1);
    expect(card()).toBeNull();
  });
});
