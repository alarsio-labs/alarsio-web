import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { palettes } from '../../theme';
import { colourOf, inBothSchemes } from '../../ui/test-support/scheme';
import { AboutScreen } from '../AboutScreen';

const user = { id: '0a000000-0000-4000-8000-00000000000a', email: 'a@x.in' };
const counts = async () => ({ waiting: 0, needFix: 0 });

describe('AboutScreen', () => {
  let open: jest.SpyInstance;
  beforeEach(() => {
    open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it('shows the version and who is signed in', async () => {
    await render(<AboutScreen user={user} appVersion="0.1.0" unsentCounts={counts} signOut={jest.fn()} />);
    expect(screen.getByText('Version 0.1.0')).toBeTruthy();
    expect(screen.getByText('Signed in as a@x.in')).toBeTruthy();
  });

  it('opens email, WhatsApp and the privacy policy', async () => {
    await render(<AboutScreen user={user} appVersion="0.1.0" unsentCounts={counts} signOut={jest.fn()} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Email support' }));
    expect(open).toHaveBeenCalledWith('mailto:support@alarsio.com');
    await fireEvent.press(screen.getByRole('button', { name: 'WhatsApp support' }));
    expect(open).toHaveBeenCalledWith('https://wa.me/917977239722');
    await fireEvent.press(screen.getByRole('link', { name: 'Privacy policy' }));
    expect(open).toHaveBeenCalledWith('https://alarsio.com/privacy');
  });

  it('asks before it signs out, even when nothing is unsent', async () => {
    const signOut = jest.fn(async () => undefined);
    await render(<AboutScreen user={user} appVersion="0.1.0" unsentCounts={counts} signOut={signOut} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByText('Sign out?')).toBeTruthy();
    expect(signOut).not.toHaveBeenCalled();

    await fireEvent.press(within(screen.getByTestId('confirm-dialog')).getByRole('button', { name: 'Sign out' }));
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it('follows the light or dark setting of the phone', async () => {
    expect(
      await inBothSchemes(
        () => render(<AboutScreen user={user} appVersion="0.1.0" unsentCounts={counts} signOut={jest.fn()} />),
        () => colourOf(screen.getByText('Version 0.1.0')),
      ),
    ).toEqual({ light: palettes.light.muted, dark: palettes.dark.muted });
  });

  it('offers System, Light and Dark, and saves the one pressed', async () => {
    const onChangeAppearance = jest.fn();
    await render(<AboutScreen user={user} appVersion="0.1.0" unsentCounts={counts} signOut={jest.fn()} onChangeAppearance={onChangeAppearance} />);
    expect(screen.getByRole('button', { name: 'System' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Light' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Dark' }));
    expect(onChangeAppearance).toHaveBeenCalledWith('dark');
  });

  it('hides the appearance choice when nothing can save it', async () => {
    await render(<AboutScreen user={user} appVersion="0.1.0" unsentCounts={counts} signOut={jest.fn()} />);
    expect(screen.queryByRole('button', { name: 'Dark' })).toBeNull();
  });
});
